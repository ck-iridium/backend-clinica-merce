import base64
import json
import re
from datetime import datetime, timedelta
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Header, BackgroundTasks
from pydantic import BaseModel
from sqlalchemy.orm import Session
from .. import database, models, schemas
from ..services.sector_blueprints import get_sector_blueprint

router = APIRouter(
    prefix="/super-admin",
    tags=["super-admin"],
)

# ---------------------------------------------------------------------
# SCHEMAS DE ENTRADA Y SALIDA
# ---------------------------------------------------------------------
class TenantOut(BaseModel):
    id: str
    name: str
    slug: str
    stripe_customer_id: Optional[str] = None
    subscription_status: str
    stripe_subscription_id: Optional[str] = None
    plan_type: str
    subscription_expires_at: Optional[datetime] = None
    custom_monthly_price: Optional[float] = None
    billing_mode: Optional[str] = "stripe"
    billing_interval: Optional[str] = "monthly"
    billing_notes: Optional[str] = None
    custom_domain: Optional[str] = None
    created_at: Optional[datetime] = None
    business_sector: Optional[str] = None
    # Cuotas y Control IA
    ai_unlimited: Optional[bool] = False
    ai_bonus_images: Optional[int] = 0
    ai_bonus_daily_actions: Optional[int] = 0
    ai_images_remaining: Optional[int] = 0
    ai_images_limit: Optional[int] = 5
    ai_images_used: Optional[int] = 0
    ai_actions_remaining: Optional[int] = 35
    ai_actions_limit: Optional[int] = 35
    ai_actions_used: Optional[int] = 0
    has_own_key: Optional[bool] = False

    class Config:
        from_attributes = True

class StatusUpdate(BaseModel):
    status: str

class PlanUpdate(BaseModel):
    plan_type: str

# ---------------------------------------------------------------------
# VERIFICACIÓN DE ROL DE SUPER ADMIN
# ---------------------------------------------------------------------
def verify_super_admin(authorization: str = Header(None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="No autorizado: Falta token Bearer")
    
    token = authorization.split(" ")[1]
    try:
        parts = token.split(".")
        if len(parts) != 3:
            raise HTTPException(status_code=401, detail="Formato de token inválido")
        payload_b64 = parts[1]
        payload_b64 += "=" * ((4 - len(payload_b64) % 4) % 4)
        payload_json = base64.b64decode(payload_b64).decode("utf-8")
        payload = json.loads(payload_json)
        
        # Obtener rol
        app_metadata = payload.get("app_metadata", {})
        role = app_metadata.get("role")
        if not role:
            user_metadata = payload.get("user_metadata", {})
            role = user_metadata.get("role")
            
        if role != "super_admin":
            raise HTTPException(status_code=403, detail="Acceso denegado: Se requiere rol de Super Admin")
            
        return payload
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=401, detail=f"Token inválido: {str(e)}")

class TenantAiQuotaUpdate(BaseModel):
    action: str  # "add_images", "add_actions", "reset_images", "reset_actions", "set_unlimited"
    amount: Optional[int] = 0
    unlimited: Optional[bool] = None

def get_tenant_out(tenant, db: Session) -> TenantOut:
    from ..limits import get_tenant_limits, check_and_reset_ai_quotas
    check_and_reset_ai_quotas(db, tenant)

    settings = db.query(models.ClinicSettings).filter(models.ClinicSettings.tenant_id == tenant.id).first()
    t_out = TenantOut.model_validate(tenant) if hasattr(TenantOut, "model_validate") else TenantOut.from_orm(tenant)
    t_out.business_sector = settings.business_sector if settings else "general"

    has_own_key = False
    if settings:
        provider = settings.ai_provider or "gemini"
        key = settings.gemini_api_key if provider == "gemini" else settings.openai_api_key
        has_own_key = bool(key and key.strip())
    t_out.has_own_key = has_own_key

    is_unlimited = bool(getattr(tenant, "ai_unlimited", False))
    t_out.ai_unlimited = is_unlimited
    
    bonus_images = getattr(tenant, "ai_bonus_images", 0) or 0
    bonus_actions = getattr(tenant, "ai_bonus_daily_actions", 0) or 0
    t_out.ai_bonus_images = bonus_images
    t_out.ai_bonus_daily_actions = bonus_actions

    plan = (tenant.plan_type or "free").lower()
    status = (tenant.subscription_status or "").lower()
    is_trial = status in ["trial", "trialing"] or plan == "free"
    limits = get_tenant_limits(plan)

    daily_actions_limit = limits.get("ai_smart_actions_daily", 35) + bonus_actions
    daily_actions_used = tenant.ai_daily_actions_used or 0
    actions_remaining = 999999 if (is_unlimited or has_own_key or plan == "gold") else max(0, daily_actions_limit - daily_actions_used)
    
    t_out.ai_actions_limit = daily_actions_limit
    t_out.ai_actions_used = daily_actions_used
    t_out.ai_actions_remaining = actions_remaining

    if is_trial:
        images_limit = 5 + bonus_images
        images_used = tenant.ai_trial_images_used or 0
    else:
        images_limit = limits.get("ai_images_monthly", 30) + bonus_images
        images_used = tenant.ai_monthly_images_used or 0
        
    images_remaining = 999999 if (is_unlimited or has_own_key) else max(0, images_limit - images_used)
    t_out.ai_images_limit = images_limit
    t_out.ai_images_used = images_used
    t_out.ai_images_remaining = images_remaining

    return t_out

# ---------------------------------------------------------------------
# ENDPOINTS DEL BACKOFFICE
# ---------------------------------------------------------------------
class CreateTenantRequest(BaseModel):
    tenant_name: str
    tenant_slug: str
    admin_name: str
    admin_email: str
    admin_password: str
    business_sector: str = "barber"
    plan_type: str = "pro"
    subscription_status: str = "active"
    custom_monthly_price: Optional[float] = None
    billing_mode: str = "manual_cash"
    billing_interval: str = "monthly"
    billing_notes: Optional[str] = None
    expiry_days: Optional[int] = None  # None = sin fecha límite; 30 / 365 para ciclo
    seed_sector_services: bool = True
    onboarding_completed: bool = True

class TenantBillingUpdate(BaseModel):
    plan_type: Optional[str] = None
    custom_monthly_price: Optional[float] = None
    clear_custom_price: bool = False
    billing_mode: Optional[str] = None
    billing_interval: Optional[str] = None
    billing_notes: Optional[str] = None
    subscription_expires_at: Optional[str] = None  # ISO str o "" para limpiar
    clear_expiry: bool = False

class ManualPaymentRequest(BaseModel):
    amount: Optional[float] = None
    billing_period: str = "monthly"  # monthly | yearly
    payment_channel: str = "manual_cash"  # manual_cash | manual_transfer
    extend_days: Optional[int] = None  # Si se omite, 30 (monthly) o 365 (yearly); 0 = no tocar vencimiento
    notes: Optional[str] = None

class StripeLinkRequest(BaseModel):
    interval: Optional[str] = None
    frontend_url: Optional[str] = None

@router.post("/tenants", response_model=TenantOut)
def create_tenant_admin(
    payload: CreateTenantRequest,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Crea y aprovisiona un nuevo inquilino (Tenant) directamente desde Backoffice Master,
    permitiendo configurar sector, plan funcional, precio personalizado y cobro manual o Stripe.
    """
    from ..services.tenant_provisioner import provision_tenant

    allowed_billing_modes = {"stripe", "manual_cash", "manual_transfer", "complimentary"}
    b_mode = (payload.billing_mode or "manual_cash").lower().strip()
    if b_mode not in allowed_billing_modes:
        raise HTTPException(status_code=400, detail="Modalidad de cobro no válida.")

    b_interval = "yearly" if (payload.billing_interval or "").lower().strip() == "yearly" else "monthly"

    expires_at = None
    if payload.expiry_days and payload.expiry_days > 0:
        expires_at = datetime.utcnow() + timedelta(days=payload.expiry_days)

    custom_price = None
    if b_mode == "complimentary":
        custom_price = 0.0
    elif payload.custom_monthly_price is not None and payload.custom_monthly_price >= 0:
        custom_price = round(float(payload.custom_monthly_price), 2)

    new_tenant = provision_tenant(
        db=db,
        tenant_name=payload.tenant_name,
        tenant_slug=payload.tenant_slug,
        admin_email=payload.admin_email.strip(),
        admin_name=payload.admin_name.strip(),
        admin_password=payload.admin_password,
        plan_type=payload.plan_type,
        subscription_status=payload.subscription_status or "active",
        subscription_expires_at=expires_at,
        business_sector=payload.business_sector,
        custom_monthly_price=custom_price,
        billing_mode=b_mode,
        billing_interval=b_interval,
        billing_notes=payload.billing_notes,
        seed_sector_services=payload.seed_sector_services,
        onboarding_completed=payload.onboarding_completed,
    )
    return get_tenant_out(new_tenant, db)

@router.put("/tenants/{tenant_id}/billing", response_model=TenantOut)
def update_tenant_billing(
    tenant_id: str,
    payload: TenantBillingUpdate,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Actualiza el plan funcional, precio personalizado, modalidad de cobro y vencimiento de un tenant.
    """
    from ..limits import normalize_plan_type
    tenant = db.query(models.Tenant).filter(models.Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Inquilino no encontrado")

    if payload.plan_type is not None:
        tenant.plan_type = normalize_plan_type(payload.plan_type)

    if payload.clear_custom_price:
        tenant.custom_monthly_price = None
    elif payload.custom_monthly_price is not None:
        if payload.custom_monthly_price < 0:
            raise HTTPException(status_code=400, detail="El precio personalizado no puede ser negativo.")
        tenant.custom_monthly_price = round(float(payload.custom_monthly_price), 2)

    if payload.billing_mode is not None:
        b_mode = payload.billing_mode.lower().strip()
        if b_mode not in {"stripe", "manual_cash", "manual_transfer", "complimentary"}:
            raise HTTPException(status_code=400, detail="Modalidad de cobro no válida.")
        tenant.billing_mode = b_mode
        if b_mode == "complimentary":
            tenant.custom_monthly_price = 0.0

    if payload.billing_interval is not None:
        tenant.billing_interval = "yearly" if payload.billing_interval.lower().strip() == "yearly" else "monthly"

    if payload.billing_notes is not None:
        tenant.billing_notes = payload.billing_notes

    if payload.clear_expiry:
        tenant.subscription_expires_at = None
    elif payload.subscription_expires_at is not None and payload.subscription_expires_at.strip() != "":
        try:
            clean_iso = payload.subscription_expires_at.replace("Z", "")
            tenant.subscription_expires_at = datetime.fromisoformat(clean_iso)
        except Exception:
            raise HTTPException(status_code=400, detail="Formato de fecha de vencimiento inválido (use ISO).")

    db.commit()
    db.refresh(tenant)
    try:
        from ..main import invalidate_tenant_cache
        invalidate_tenant_cache(tenant.id)
    except Exception:
        pass
    return get_tenant_out(tenant, db)

@router.post("/tenants/{tenant_id}/register-manual-payment", response_model=TenantOut)
def register_manual_payment(
    tenant_id: str,
    payload: ManualPaymentRequest,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Registra un cobro manual (efectivo o transferencia) para el tenant,
    activa la cuenta y extiende su ciclo si procede.
    """
    import uuid
    import random
    import string

    tenant = db.query(models.Tenant).filter(models.Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Inquilino no encontrado")

    period = "yearly" if (payload.billing_period or "").lower().strip() == "yearly" else "monthly"
    default_prices = {"free": 0.0, "basic": 39.0, "pro": 69.0, "gold": 129.0}
    resolved_monthly = float(tenant.custom_monthly_price) if tenant.custom_monthly_price is not None else default_prices.get((tenant.plan_type or "pro").lower(), 69.0)
    amount = payload.amount if payload.amount is not None else (resolved_monthly * 12 if period == "yearly" else resolved_monthly)

    tenant.subscription_status = "active"
    if payload.payment_channel in ("manual_cash", "manual_transfer", "complimentary"):
        tenant.billing_mode = payload.payment_channel

    if payload.extend_days is None:
        days = 365 if period == "yearly" else 30
    else:
        days = payload.extend_days

    if days > 0:
        base_date = tenant.subscription_expires_at if (tenant.subscription_expires_at and tenant.subscription_expires_at > datetime.utcnow()) else datetime.utcnow()
        tenant.subscription_expires_at = base_date + timedelta(days=days)

    user = db.query(models.User).filter(models.User.tenant_id == tenant.id).first()
    if user:
        ref = "CASH-" + "".join(random.choices(string.ascii_uppercase + string.digits, k=5))
        log_req = models.SubscriptionRequest(
            id=str(uuid.uuid4()),
            tenant_id=tenant.id,
            user_id=user.id,
            plan_type=tenant.plan_type or "pro",
            billing_period=period,
            amount=round(float(amount), 2),
            reference_code=ref,
            status="approved",
            notes=payload.notes or f"Cobro manual ({tenant.billing_mode}) registrado desde Super Admin"
        )
        db.add(log_req)

    db.commit()
    db.refresh(tenant)
    try:
        from ..main import invalidate_tenant_cache
        invalidate_tenant_cache(tenant.id)
    except Exception:
        pass
    return get_tenant_out(tenant, db)

@router.post("/tenants/{tenant_id}/stripe-link")
def generate_tenant_stripe_link(
    tenant_id: str,
    payload: StripeLinkRequest,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Genera un enlace directo de Stripe Checkout para este tenant respetando
    su precio personalizado si lo tiene configurado.
    """
    import os
    from ..services.stripe_service import StripeService

    tenant = db.query(models.Tenant).filter(models.Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Inquilino no encontrado")

    user = db.query(models.User).filter(models.User.tenant_id == tenant.id).first()
    owner_email = user.email if user else None
    interval = (payload.interval or tenant.billing_interval or "monthly").lower().strip()
    frontend_url = (payload.frontend_url or os.environ.get("FRONTEND_URL") or f"https://{tenant.slug}.probookia.com").rstrip("/")

    custom_cents = None
    if tenant.custom_monthly_price is not None and float(tenant.custom_monthly_price) > 0:
        custom_cents = int(round(float(tenant.custom_monthly_price) * 100))

    url = StripeService.create_subscription_session(
        tenant_id=tenant.id,
        plan_type=tenant.plan_type or "pro",
        stripe_customer_id=tenant.stripe_customer_id,
        frontend_url=frontend_url,
        interval=interval,
        plan=tenant.plan_type or "pro",
        email=owner_email,
        custom_amount_cents=custom_cents
    )
    return {"url": url, "custom_monthly_price": float(tenant.custom_monthly_price) if tenant.custom_monthly_price is not None else None}

@router.get("/tenants", response_model=List[TenantOut])
def get_tenants(
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Obtiene la lista de todos los inquilinos (Tenants) en el SaaS.
    """
    tenants = db.query(models.Tenant).order_by(models.Tenant.created_at.desc()).all()
    return [get_tenant_out(t, db) for t in tenants]

@router.post("/tenants/{tenant_id}/status", response_model=TenantOut)
def update_tenant_status(
    tenant_id: str,
    payload: StatusUpdate,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Actualiza manualmente el estado de suscripción de un inquilino.
    """
    if payload.status not in ["active", "suspended", "canceled"]:
        raise HTTPException(status_code=400, detail="Estado no permitido. Debe ser 'active', 'suspended' o 'canceled'")
    
    tenant = db.query(models.Tenant).filter(models.Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Inquilino no encontrado")
        
    tenant.subscription_status = payload.status
    if payload.status == "active":
        if not tenant.subscription_expires_at or tenant.subscription_expires_at < datetime.utcnow():
            tenant.subscription_expires_at = datetime.utcnow() + timedelta(days=30)
    db.commit()
    db.refresh(tenant)
    try:
        from ..main import invalidate_tenant_cache
        invalidate_tenant_cache(tenant.id)
    except Exception:
        pass
    return get_tenant_out(tenant, db)

@router.put("/tenants/{tenant_id}/plan", response_model=TenantOut)
def update_tenant_plan(
    tenant_id: str,
    payload: PlanUpdate,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Actualiza manualmente el tipo de plan de un inquilino.
    """
    plan = payload.plan_type.lower()
    if plan not in ["free", "basic", "pro", "gold"]:
        raise HTTPException(status_code=400, detail="Plan no permitido. Debe ser 'free', 'basic', 'pro' o 'gold'")
    
    tenant = db.query(models.Tenant).filter(models.Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Inquilino no encontrado")
        
    tenant.plan_type = plan
    db.commit()
    db.refresh(tenant)
    return get_tenant_out(tenant, db)

class SectorUpdate(BaseModel):
    business_sector: str

@router.put("/tenants/{tenant_id}/sector", response_model=TenantOut)
def update_tenant_sector(
    tenant_id: str,
    payload: SectorUpdate,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Actualiza manualmente el sector del negocio de un inquilino.
    """
    sector = payload.business_sector.lower()
    allowed_sectors = ["clinical", "beauty", "veterinary", "automotive", "home_services", "professional", "general", "barber", "dental"]
    if sector not in allowed_sectors:
        raise HTTPException(status_code=400, detail=f"Sector no permitido. Debe ser uno de: {', '.join(allowed_sectors)}")
    
    tenant = db.query(models.Tenant).filter(models.Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Inquilino no encontrado")

    blueprint = get_sector_blueprint(sector)
    settings = db.query(models.ClinicSettings).filter(models.ClinicSettings.tenant_id == tenant_id).first()
    if not settings:
        settings = models.ClinicSettings(
            tenant_id=tenant_id,
            clinic_name="Negocio",
            business_sector=sector
        )
        db.add(settings)
    else:
        settings.business_sector = sector

    # Actualizar tokens de branding si aplica
    branding = blueprint.get("branding", {})
    if branding.get("branding_font_headings"):
        settings.branding_font_headings = branding["branding_font_headings"]
    if branding.get("branding_font_body"):
        settings.branding_font_body = branding["branding_font_body"]
    if branding.get("theme_palette"):
        settings.theme_palette = branding["theme_palette"]

    # Sincronizar imágenes de SiteContent para que no queden desiertas
    site_content = db.query(models.SiteContent).filter(models.SiteContent.tenant_id == tenant_id).first()
    if site_content:
        sc_blueprint = blueprint.get("site_content", {})
        if not site_content.hero_image_url or "beauty/hero.jpg" in site_content.hero_image_url:
            site_content.hero_image_url = sc_blueprint.get("hero_image_url")
        if not site_content.about_image_url or "beauty/about.jpg" in site_content.about_image_url:
            site_content.about_image_url = sc_blueprint.get("about_image_url")
    
    db.commit()
    return get_tenant_out(tenant, db)

# ---------------------------------------------------------------------
# GESTIÓN DE CUOTAS Y CONTROL DE IA PARA TENANTS
# ---------------------------------------------------------------------
@router.get("/tenants/{tenant_id}/ai-quota", response_model=TenantOut)
def get_tenant_ai_quota(
    tenant_id: str,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Obtiene la cuota, consumos y estado del modo ilimitado de IA de un inquilino.
    """
    tenant = db.query(models.Tenant).filter(models.Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Inquilino no encontrado")
    return get_tenant_out(tenant, db)

@router.post("/tenants/{tenant_id}/ai-quota", response_model=TenantOut)
def update_tenant_ai_quota(
    tenant_id: str,
    payload: TenantAiQuotaUpdate,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Gestiona las cuotas y límites de IA para un inquilino:
    - add_images: suma N imágenes extra de bono
    - add_actions: suma N acciones de redacción diarias de bono
    - reset_images: resetea a 0 el consumo de imágenes (trial y mensual)
    - reset_actions: resetea a 0 el consumo de acciones de texto del día
    - set_unlimited: conmuta el modo ilimitado VIP para este tenant
    """
    tenant = db.query(models.Tenant).filter(models.Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Inquilino no encontrado")

    action = payload.action.lower()
    amount = payload.amount or 0

    if action == "add_images":
        tenant.ai_bonus_images = max(0, (tenant.ai_bonus_images or 0) + amount)
    elif action == "add_actions":
        tenant.ai_bonus_daily_actions = max(0, (tenant.ai_bonus_daily_actions or 0) + amount)
    elif action == "reset_images":
        tenant.ai_trial_images_used = 0
        tenant.ai_monthly_images_used = 0
    elif action == "reset_actions":
        tenant.ai_daily_actions_used = 0
    elif action == "set_unlimited":
        if payload.unlimited is not None:
            tenant.ai_unlimited = payload.unlimited
    else:
        raise HTTPException(status_code=400, detail=f"Acción '{payload.action}' no válida")

    db.commit()
    db.refresh(tenant)
    return get_tenant_out(tenant, db)

# ---------------------------------------------------------------------
# IMPERSONACIÓN (MODO SOPORTE)
# ---------------------------------------------------------------------
import hmac
import hashlib
import os
from datetime import timedelta

def generate_impersonation_token(tenant_id: str, slug: str, name: str) -> str:
    secret = os.environ.get("JWT_SECRET_KEY", "super-admin-secret-key-123")
    payload = {
        "impersonate": "true",
        "tenant_id": tenant_id,
        "slug": slug,
        "name": name,
        "exp": (datetime.utcnow() + timedelta(hours=2)).isoformat()
    }
    
    # Base64 encode header and payload
    header = {"alg": "HS256", "typ": "JWT"}
    header_b64 = base64.urlsafe_b64encode(json.dumps(header).encode()).decode().rstrip("=")
    payload_b64 = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
    
    # Create signature
    message = f"{header_b64}.{payload_b64}"
    sig = hmac.new(secret.encode(), message.encode(), hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(sig).decode().rstrip("=")
    
    return f"{message}.{sig_b64}"

@router.post("/impersonate/{tenant_id}")
def impersonate_tenant(
    tenant_id: str,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Genera un token de impersonación firmado para un tenant específico (Modo Soporte).
    """
    tenant = db.query(models.Tenant).filter(models.Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Inquilino no encontrado")
        
    token = generate_impersonation_token(tenant.id, tenant.slug, tenant.name)
    return {
        "success": True,
        "token": token,
        "tenant_id": tenant.id,
        "slug": tenant.slug,
        "name": tenant.name
    }

class SaasSettingsUpdate(BaseModel):
    allow_search_engine_indexing: Optional[bool] = None
    google_site_verification: Optional[str] = None
    gtm_container_id: Optional[str] = None
    google_ads_id: Optional[str] = None
    google_ads_conversion_label: Optional[str] = None
    google_analytics_id: Optional[str] = None
    google_verification_filename: Optional[str] = None
    google_verification_content: Optional[str] = None

@router.get("/settings")
def get_saas_settings(
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Obtiene los ajustes globales del SaaS (Tenant por defecto de Probookia).
    """
    settings = db.query(models.ClinicSettings).filter(models.ClinicSettings.tenant_id == "00000000-0000-0000-0000-000000000000").first()
    if not settings:
        settings = models.ClinicSettings(tenant_id="00000000-0000-0000-0000-000000000000")
        db.add(settings)
        db.commit()
        db.refresh(settings)

    integrations = settings.integrations_config or {}
    verification_file = integrations.get("google_verification_file") or {}
    return {
        "allow_search_engine_indexing": settings.allow_search_engine_indexing if settings.allow_search_engine_indexing is not None else True,
        "google_site_verification": settings.google_site_verification or "",
        "gtm_container_id": settings.gtm_container_id or "",
        "google_ads_id": settings.google_ads_id or "",
        "google_ads_conversion_label": settings.google_ads_conversion_label or "",
        "google_analytics_id": integrations.get("google_analytics_id", "") or "",
        "google_verification_filename": verification_file.get("filename", "") or "",
        "google_verification_content": verification_file.get("content", "") or ""
    }

@router.patch("/settings")
def update_saas_settings(
    payload: SaasSettingsUpdate,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Actualiza los ajustes globales del SaaS (Tenant por defecto de Probookia).
    """
    import os
    from sqlalchemy.orm.attributes import flag_modified

    settings = db.query(models.ClinicSettings).filter(models.ClinicSettings.tenant_id == "00000000-0000-0000-0000-000000000000").first()
    if not settings:
        settings = models.ClinicSettings(tenant_id="00000000-0000-0000-0000-000000000000")
        db.add(settings)

    if payload.allow_search_engine_indexing is not None:
        settings.allow_search_engine_indexing = payload.allow_search_engine_indexing

    if payload.google_site_verification is not None:
        val = payload.google_site_verification.strip()
        if 'content=' in val:
            m = re.search(r'content=["\']([^"\']+)["\']', val, re.IGNORECASE)
            if m:
                val = m.group(1).strip()
        settings.google_site_verification = val

    if payload.gtm_container_id is not None:
        settings.gtm_container_id = payload.gtm_container_id.strip()

    if payload.google_ads_id is not None:
        val = payload.google_ads_id.strip()
        if val and not val.upper().startswith('AW-'):
            if re.match(r'^[0-9]+$', val):
                val = f"AW-{val}"
        settings.google_ads_id = val

    if payload.google_ads_conversion_label is not None:
        settings.google_ads_conversion_label = payload.google_ads_conversion_label.strip()

    current_integrations = dict(settings.integrations_config or {})
    modified_integrations = False

    if payload.google_analytics_id is not None:
        current_integrations["google_analytics_id"] = payload.google_analytics_id.strip()
        modified_integrations = True

    if payload.google_verification_filename is not None:
        fname = payload.google_verification_filename.strip()
        fcontent = (payload.google_verification_content or "").strip()
        if fname:
            current_integrations["google_verification_file"] = {
                "filename": fname,
                "content": fcontent,
                "uploaded_at": datetime.utcnow().isoformat()
            }
            # Si el token no estaba configurado, extraerlo del nombre o contenido
            token_match = re.search(r'google([a-zA-Z0-9_-]+)\.html', fname)
            if token_match and not settings.google_site_verification:
                settings.google_site_verification = token_match.group(1)
            # Guardar archivo estático físicamente si es posible
            try:
                base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
                public_path = os.path.join(base_dir, "frontend", "public", fname)
                with open(public_path, "w", encoding="utf-8") as f:
                    f.write(fcontent or f"google-site-verification: {fname}")
            except Exception as e:
                print(f"[SuperAdmin] No se pudo escribir archivo estático: {e}")
        else:
            current_integrations.pop("google_verification_file", None)
        modified_integrations = True

    if modified_integrations:
        settings.integrations_config = current_integrations
        flag_modified(settings, "integrations_config")

    db.commit()
    db.refresh(settings)

    integrations = settings.integrations_config or {}
    verification_file = integrations.get("google_verification_file") or {}
    return {
        "allow_search_engine_indexing": settings.allow_search_engine_indexing if settings.allow_search_engine_indexing is not None else True,
        "google_site_verification": settings.google_site_verification or "",
        "gtm_container_id": settings.gtm_container_id or "",
        "google_ads_id": settings.google_ads_id or "",
        "google_ads_conversion_label": settings.google_ads_conversion_label or "",
        "google_analytics_id": integrations.get("google_analytics_id", "") or "",
        "google_verification_filename": verification_file.get("filename", "") or "",
        "google_verification_content": verification_file.get("content", "") or ""
    }

class TenantDomainUpdate(BaseModel):
    custom_domain: Optional[str] = None

@router.put("/tenants/{tenant_id}/domain", response_model=TenantOut)
def update_tenant_domain(
    tenant_id: str,
    payload: TenantDomainUpdate,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Actualiza el dominio personalizado de un inquilino de forma persistente.
    """
    tenant = db.query(models.Tenant).filter(models.Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Inquilino no encontrado")
    
    # Limpiar espacios en blanco
    domain_value = payload.custom_domain.strip() if payload.custom_domain else None
    if domain_value == "":
        domain_value = None

    # Validar formato de dominio si no es None
    if domain_value is not None:
        DOMAIN_REGEX = re.compile(
            r'^(?:[a-zA-Z0-9]'
            r'(?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+'
            r'[a-zA-Z]{2,18}$'
        )
        if not DOMAIN_REGEX.match(domain_value):
            raise HTTPException(
                status_code=400,
                detail=f"'{domain_value}' no es un formato de dominio válido. Debe incluir una extensión válida (ej: .com, .es)."
            )

    tenant.custom_domain = domain_value
    db.commit()
    db.refresh(tenant)
    return get_tenant_out(tenant, db)


# ---------------------------------------------------------------------
# CMS MARKETING & SHOWCASE ENDPOINTS
# ---------------------------------------------------------------------
class HeroTabItem(BaseModel):
    id: str
    label: str
    image_url: Optional[str] = ""
    mobile_image_url: Optional[str] = ""


class LandingMarketingSettingsOut(BaseModel):
    id: str
    hero_title: str
    hero_subtitle: str
    hero_tabs: Optional[List[HeroTabItem]] = []
    hero_image_1: Optional[str] = None
    hero_image_2: Optional[str] = None
    hero_image_3: Optional[str] = None
    logo_svg: Optional[str] = None
    logo_footer_svg: Optional[str] = None
    primary_color: Optional[str] = None
    secondary_color: Optional[str] = None
    tertiary_color: Optional[str] = None
    font_family: Optional[str] = None
    font_family_body: Optional[str] = "inter"
    font_weight_headings: Optional[str] = "semibold"
    favicon_url: Optional[str] = None
    seo_title: Optional[str] = None
    seo_description: Optional[str] = None
    seo_keywords: Optional[str] = None
    pain_comparison: Optional[Dict[str, Any]] = None
    pillars: Optional[Dict[str, Any]] = None

    class Config:
        from_attributes = True


class LandingMarketingSettingsUpdate(BaseModel):
    hero_title: str
    hero_subtitle: str
    hero_tabs: Optional[List[HeroTabItem]] = None
    hero_image_1: Optional[str] = None
    hero_image_2: Optional[str] = None
    hero_image_3: Optional[str] = None
    logo_svg: Optional[str] = None
    logo_footer_svg: Optional[str] = None
    primary_color: Optional[str] = None
    secondary_color: Optional[str] = None
    tertiary_color: Optional[str] = None
    font_family: Optional[str] = None
    font_family_body: Optional[str] = "inter"
    font_weight_headings: Optional[str] = "semibold"
    favicon_url: Optional[str] = None
    seo_title: Optional[str] = None
    seo_description: Optional[str] = None
    seo_keywords: Optional[str] = None
    pain_comparison: Optional[Dict[str, Any]] = None
    pillars: Optional[Dict[str, Any]] = None


class LandingShowcaseSectorOut(BaseModel):
    id: str
    title: str
    slug: str
    badge_text: Optional[str] = None
    video_url: Optional[str] = None
    image_url: Optional[str] = None
    order_index: int

    class Config:
        from_attributes = True


class LandingShowcaseSectorCreateUpdate(BaseModel):
    title: str
    slug: str
    badge_text: Optional[str] = None
    video_url: Optional[str] = None
    image_url: Optional[str] = None
    order_index: int = 0


DEFAULT_SHOWCASE_SECTORS = [
    {
        "slug": "clinicas",
        "title": "Clínicas & Wellness",
        "badge_text": "Clínicas Estéticas",
        "image_url": "https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?auto=format&fit=crop&w=800&q=80",
        "video_url": "https://assets.mixkit.co/videos/preview/mixkit-dermatologist-examining-a-patients-face-with-magnifier-40545-large.mp4",
        "order_index": 0
    },
    {
        "slug": "barberias",
        "title": "Barberías Premium",
        "badge_text": "Barberías Selectas",
        "image_url": "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=800&q=80",
        "video_url": "https://assets.mixkit.co/videos/preview/mixkit-barber-shaving-a-man-with-a-razor-41223-large.mp4",
        "order_index": 1
    },
    {
        "slug": "dentistas",
        "title": "Consultorios Dentales",
        "badge_text": "Odontología Avanzada",
        "image_url": "https://images.unsplash.com/photo-1629909613654-28e377c37b09?auto=format&fit=crop&w=800&q=80",
        "video_url": "https://assets.mixkit.co/videos/preview/mixkit-dentist-adjusting-a-surgical-light-in-clinic-40549-large.mp4",
        "order_index": 2
    },
    {
        "slug": "peluquerias",
        "title": "Salones de Belleza",
        "badge_text": "Salones de Alta Costura",
        "image_url": "https://images.unsplash.com/photo-1560066984-138dadb4c035?auto=format&fit=crop&w=800&q=80",
        "video_url": "https://assets.mixkit.co/videos/preview/mixkit-hairdresser-cutting-hair-of-a-woman-in-salon-40552-large.mp4",
        "order_index": 3
    },
    {
        "slug": "tattoos",
        "title": "Estudios Tattoo",
        "badge_text": "Tattoos Shop",
        "image_url": "https://images.unsplash.com/photo-1598371839696-5c5bb00bdc28?auto=format&fit=crop&w=800&q=80",
        "video_url": "https://assets.mixkit.co/videos/preview/mixkit-tattoo-artist-working-on-a-design-41224-large.mp4",
        "order_index": 4
    }
]

def ensure_showcase_sectors_defaults(db: Session):
    try:
        existing = {s.slug: s for s in db.query(models.LandingShowcaseSector).all()}
        if not existing:
            # Solo si la tabla está completamente vacía sembramos los sectores iniciales
            for default in DEFAULT_SHOWCASE_SECTORS:
                new_sec = models.LandingShowcaseSector(
                    title=default["title"],
                    slug=default["slug"],
                    badge_text=default["badge_text"],
                    image_url=default["image_url"],
                    video_url=default["video_url"],
                    order_index=default["order_index"]
                )
                db.add(new_sec)
            db.commit()
        else:
            # Si ya existen sectores, NUNCA re-insertar sectores eliminados por el usuario
            modified = False
            for slug, default in {d["slug"]: d for d in DEFAULT_SHOWCASE_SECTORS}.items():
                if slug in existing:
                    s = existing[slug]
                    if not s.image_url:
                        s.image_url = default["image_url"]
                        modified = True
                    if not s.video_url:
                        s.video_url = default["video_url"]
                        modified = True
                    if not s.badge_text:
                        s.badge_text = default["badge_text"]
                        modified = True
            if modified:
                db.commit()
    except Exception as e:
        db.rollback()
        print(f"Error sincronizando sectores por defecto: {e}")


DEFAULT_PAIN_COMPARISON = {
    "badge": "El Dolor del Mercado",
    "title": "¿Por qué pagar 5 programas si puedes tenerlo todo en uno?",
    "subtitle": "La mayoría de clínicas sufren un caos de contraseñas, datos desincronizados y sobrecostes mensuales. ProBookia unifica todo el ecosistema.",
    "old_model": {
        "badge": "El Modelo Antiguo y Fragmentado",
        "title": "Herramientas Dispersas",
        "items": [
            {"id": "old-1", "concept": "Web + Hosting + Mantenimiento (WordPress)", "cost": "~40€/mes"},
            {"id": "old-2", "concept": "Motor de reservas online (Fresha / Treatwell)", "cost": "~50€/mes + comisiones"},
            {"id": "old-3", "concept": "Software médico LOPD & Consentimientos en papel", "cost": "~70€/mes"},
            {"id": "old-4", "concept": "TPV de mostrador y facturación separada", "cost": "~30€/mes"},
            {"id": "old-5", "concept": "Copiloto de IA o redacción externa", "cost": "~30€/mes"}
        ],
        "total_label": "Gasto Medio Mensual",
        "total_amount": "220€/mes",
        "footnote": "+ Pérdida de tiempo en 5 inicios de sesión distintos."
    },
    "suite_model": {
        "corner_badge": "Suite Todo-en-Uno",
        "badge": "La Solución Unificada",
        "title": "ProBookia Suite",
        "features": [
            {"id": "pro-1", "title": "Web de Lujo con CMS:", "description": "Edita fotos, vídeos y catálogo en minutos."},
            {"id": "pro-2", "title": "Reservas 24/7 sin comisiones:", "description": "Fianza anti-plantones Stripe Connect."},
            {"id": "pro-3", "title": "Fichas LOPD & Consentimientos:", "description": "Firma manuscrita en tablet/móvil."},
            {"id": "pro-4", "title": "Caja TPV & Facturas PDF:", "description": "Cobro express por Bizum, tarjeta y bonos."},
            {"id": "pro-5", "title": "Copiloto IA Integrado:", "description": "Asistente en tu base de datos para redactar y gestionar."}
        ],
        "pricing_label": "Todo Incluido Desde",
        "pricing_amount": "39€/mes",
        "cta_text": "Probar Gratis"
    }
}

DEFAULT_PILLARS = {
    "badge": "Arquitectura de Producto",
    "title": "Los 4 Pilares del Ecosistema",
    "subtitle": "Todo lo que una clínicas de alta gama necesita para operar con la máxima sofisticación y cero fricción técnica.",
    "items": [
        {
            "id": "pillar-1",
            "number_badge": "Pilar 01",
            "title": "Presencia Web de Lujo",
            "description": "CMS visual modular sin tocar código. Catálogo de tratamientos con fotos y tiempos de cabina, vídeos de alta definición, páginas personalizadas y SEO automático.",
            "footer_highlight": "Tu marca propia en el centro",
            "icon": "globe"
        },
        {
            "id": "pillar-2",
            "number_badge": "Pilar 02",
            "title": "Motor de Reservas 24/7",
            "description": "El paciente reserva desde su smartphone a cualquier hora en 3 pasos. Depósito o fianza anti-plantones obligatoria con Stripe Connect para erradicar las incomparecencias.",
            "footer_highlight": "Cero ausencias no avisadas",
            "icon": "calendar"
        },
        {
            "id": "pillar-3",
            "number_badge": "Pilar 03",
            "title": "ERP, Legalidad & Caja",
            "description": "Fichas médicas con firma manuscrita LOPD sin papel, TPV express de mostrador para cobros por Bizum/tarjeta, facturación correlativa y emisión de bonos multisesión.",
            "footer_highlight": "100% Blindaje legal y fiscal",
            "icon": "receipt"
        },
        {
            "id": "pillar-4",
            "number_badge": "Pilar 04",
            "title": "AI Webmaster Copilot",
            "description": "Tu asistente con inteligencia artificial integrado en tu base de datos. Redacta descripciones de tratamientos, traduce contenidos y ayuda a tu equipo en la operativa diaria.",
            "footer_highlight": "Inteligencia sin esfuerzo",
            "icon": "bot"
        }
    ]
}

DEFAULT_HERO_TABS = [
    {
        "id": "tab-agenda",
        "label": "Agenda & Reservas",
        "image_url": "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1600&q=80"
    },
    {
        "id": "tab-emr",
        "label": "Fichas Clínicas LOPD",
        "image_url": "https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=1600&q=80"
    },
    {
        "id": "tab-caja",
        "label": "Caja y Pagos",
        "image_url": "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=1600&q=80"
    },
    {
        "id": "tab-marketing",
        "label": "Marketing & Fidelización",
        "image_url": "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1600&q=80"
    }
]


# 1. PUBLIC ENDPOINT (No authentication required)
@router.get("/marketing/public")
def get_public_marketing_content(db: Session = Depends(database.get_db)):
    """
    Endpoint público para que la landing consuma textos de portada y sectores ordenados.
    """
    settings = db.query(models.LandingMarketingSettings).filter(models.LandingMarketingSettings.id == "global").first()
    if not settings:
        settings = models.LandingMarketingSettings(
            id="global",
            hero_title="El único software que tu clínica volverá a necesitar.",
            hero_subtitle="Probookia unifica tu agenda, cobros, fichas médicas y marketing en una sola pantalla. Menos herramientas, cero fricción, más rentabilidad.",
            hero_tabs=DEFAULT_HERO_TABS
        )
        db.add(settings)
        db.commit()
        db.refresh(settings)
        
    ensure_showcase_sectors_defaults(db)
    sectors = db.query(models.LandingShowcaseSector).order_by(models.LandingShowcaseSector.order_index.asc()).all()
    return {
        "settings": {
            "hero_title": settings.hero_title,
            "hero_subtitle": settings.hero_subtitle,
            "hero_tabs": settings.hero_tabs or DEFAULT_HERO_TABS,
            "hero_image_1": settings.hero_image_1,
            "hero_image_2": settings.hero_image_2,
            "hero_image_3": settings.hero_image_3,
            "logo_svg": settings.logo_svg,
            "logo_footer_svg": settings.logo_footer_svg,
            "primary_color": settings.primary_color,
            "secondary_color": settings.secondary_color,
            "tertiary_color": settings.tertiary_color,
            "font_family": settings.font_family,
            "font_family_body": settings.font_family_body or "inter",
            "font_weight_headings": settings.font_weight_headings,
            "favicon_url": settings.favicon_url,
            "seo_title": settings.seo_title,
            "seo_description": settings.seo_description,
            "seo_keywords": settings.seo_keywords,
            "pain_comparison": settings.pain_comparison or DEFAULT_PAIN_COMPARISON,
            "pillars": settings.pillars or DEFAULT_PILLARS
        },
        "sectors": [
            {
                "id": s.id,
                "title": s.title,
                "slug": s.slug,
                "badge_text": s.badge_text,
                "video_url": s.video_url,
                "image_url": s.image_url,
                "order_index": s.order_index
            } for s in sectors
        ]
    }


# 2. PROTECTED ENDPOINTS (Requiere rol de Super Admin)
@router.get("/marketing/settings", response_model=LandingMarketingSettingsOut)
def get_marketing_settings(
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    settings = db.query(models.LandingMarketingSettings).filter(models.LandingMarketingSettings.id == "global").first()
    if not settings:
        settings = models.LandingMarketingSettings(
            id="global",
            hero_title="El único software que tu clínica volverá a necesitar.",
            hero_subtitle="Probookia unifica tu agenda, cobros, fichas médicas y marketing en una sola pantalla. Menos herramientas, cero fricción, más rentabilidad.",
            hero_tabs=DEFAULT_HERO_TABS
        )
        db.add(settings)
        db.commit()
        db.refresh(settings)
    else:
        needs_commit = False
        if not settings.hero_tabs:
            settings.hero_tabs = DEFAULT_HERO_TABS
            needs_commit = True
        if not settings.pain_comparison:
            settings.pain_comparison = DEFAULT_PAIN_COMPARISON
            needs_commit = True
        if not settings.pillars:
            settings.pillars = DEFAULT_PILLARS
            needs_commit = True
        if needs_commit:
            db.commit()
            db.refresh(settings)
    return settings


@router.put("/marketing/settings", response_model=LandingMarketingSettingsOut)
def update_marketing_settings(
    payload: LandingMarketingSettingsUpdate,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    settings = db.query(models.LandingMarketingSettings).filter(models.LandingMarketingSettings.id == "global").first()
    if not settings:
        settings = models.LandingMarketingSettings(id="global")
        db.add(settings)
    settings.hero_title = payload.hero_title
    settings.hero_subtitle = payload.hero_subtitle
    if payload.hero_tabs is not None:
        settings.hero_tabs = [item.model_dump() if hasattr(item, 'model_dump') else item.dict() if hasattr(item, 'dict') else item for item in payload.hero_tabs]
    settings.hero_image_1 = payload.hero_image_1
    settings.hero_image_2 = payload.hero_image_2
    settings.hero_image_3 = payload.hero_image_3
    settings.logo_svg = payload.logo_svg
    settings.logo_footer_svg = payload.logo_footer_svg
    settings.primary_color = payload.primary_color
    settings.secondary_color = payload.secondary_color
    settings.tertiary_color = payload.tertiary_color
    settings.font_family = payload.font_family
    settings.font_family_body = payload.font_family_body
    settings.font_weight_headings = payload.font_weight_headings
    settings.favicon_url = payload.favicon_url
    settings.seo_title = payload.seo_title
    settings.seo_description = payload.seo_description
    settings.seo_keywords = payload.seo_keywords
    if payload.pain_comparison is not None:
        settings.pain_comparison = payload.pain_comparison
    if payload.pillars is not None:
        settings.pillars = payload.pillars
    db.commit()
    db.refresh(settings)
    return settings


@router.get("/marketing/sectors", response_model=List[LandingShowcaseSectorOut])
def get_marketing_sectors(
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    ensure_showcase_sectors_defaults(db)
    return db.query(models.LandingShowcaseSector).order_by(models.LandingShowcaseSector.order_index.asc()).all()


@router.post("/marketing/sectors", response_model=LandingShowcaseSectorOut)
def create_marketing_sector(
    payload: LandingShowcaseSectorCreateUpdate,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    # Validar slug único
    existing = db.query(models.LandingShowcaseSector).filter(models.LandingShowcaseSector.slug == payload.slug.strip()).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"El slug '{payload.slug}' ya está en uso por otro sector.")
        
    sector = models.LandingShowcaseSector(
        title=payload.title.strip(),
        slug=payload.slug.strip(),
        badge_text=payload.badge_text.strip() if payload.badge_text else None,
        video_url=payload.video_url.strip() if payload.video_url else None,
        image_url=payload.image_url.strip() if payload.image_url else None,
        order_index=payload.order_index
    )
    db.add(sector)
    db.commit()
    db.refresh(sector)
    return sector


@router.put("/marketing/sectors/{sector_id}", response_model=LandingShowcaseSectorOut)
def update_marketing_sector(
    sector_id: str,
    payload: LandingShowcaseSectorCreateUpdate,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    sector = db.query(models.LandingShowcaseSector).filter(models.LandingShowcaseSector.id == sector_id).first()
    if not sector:
        raise HTTPException(status_code=404, detail="Sector no encontrado")
        
    # Validar slug único si cambia
    if sector.slug != payload.slug.strip():
        existing = db.query(models.LandingShowcaseSector).filter(models.LandingShowcaseSector.slug == payload.slug.strip()).first()
        if existing:
            raise HTTPException(status_code=400, detail=f"El slug '{payload.slug}' ya está en uso por otro sector.")
            
    sector.title = payload.title.strip()
    sector.slug = payload.slug.strip()
    sector.badge_text = payload.badge_text.strip() if payload.badge_text else None
    sector.video_url = payload.video_url.strip() if payload.video_url else None
    sector.image_url = payload.image_url.strip() if payload.image_url else None
    sector.order_index = payload.order_index
    
    db.commit()
    db.refresh(sector)
    return sector


@router.delete("/marketing/sectors/{sector_id}")
def delete_marketing_sector(
    sector_id: str,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    sector = db.query(models.LandingShowcaseSector).filter(models.LandingShowcaseSector.id == sector_id).first()
    if not sector:
        raise HTTPException(status_code=404, detail="Sector no encontrado")
    db.delete(sector)
    db.commit()
    return {"success": True, "message": f"Sector '{sector.title}' eliminado correctamente."}


@router.delete("/tenants/{tenant_id}")
def hard_delete_tenant(
    tenant_id: str,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Realiza un borrado físico en cascada (Hard Delete) de un inquilino,
    eliminando todas sus dependencias y borrando sus archivos de Supabase Storage.
    """
    import os
    tenant = db.query(models.Tenant).filter(models.Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Inquilino no encontrado")

    tenant_name = tenant.name

    # 1. Obtener y eliminar físicamente los archivos del inquilino en Supabase Storage
    supabase_url = os.environ.get("SUPABASE_URL")
    supabase_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    deleted_files = []

    if supabase_url and supabase_key:
        try:
            from supabase import create_client, Client
            supabase: Client = create_client(supabase_url, supabase_key)
            
            # Obtener nombres de archivos registrados para este tenant
            tenant_media = db.query(models.Media).filter(models.Media.tenant_id == tenant_id).all()
            filenames_to_delete = [media.filename for media in tenant_media if media.filename]
            
            if filenames_to_delete:
                supabase.storage.from_("media").remove(filenames_to_delete)
                deleted_files = filenames_to_delete
        except Exception as e:
            # Registramos el error de almacenamiento pero permitimos continuar con la DB para evitar bloqueos
            print(f"Advertencia: No se pudieron borrar archivos del Storage: {str(e)}")

    # 2. Ejecutar eliminación en cascada quirúrgica y atómica en DB
    try:
        # Oleada 1: Hojas con múltiples dependencias cruzadas
        db.query(models.SubscriptionRequest).filter(models.SubscriptionRequest.tenant_id == tenant_id).delete(synchronize_session=False)
        db.query(models.StaffSchedule).filter(models.StaffSchedule.tenant_id == tenant_id).delete(synchronize_session=False)
        db.query(models.Appointment).filter(models.Appointment.tenant_id == tenant_id).delete(synchronize_session=False)
        db.query(models.Consent).filter(models.Consent.tenant_id == tenant_id).delete(synchronize_session=False)
        db.query(models.Voucher).filter(models.Voucher.tenant_id == tenant_id).delete(synchronize_session=False)
        db.query(models.Invoice).filter(models.Invoice.tenant_id == tenant_id).delete(synchronize_session=False)
        db.query(models.Notification).filter(models.Notification.tenant_id == tenant_id).delete(synchronize_session=False)
        db.query(models.Media).filter(models.Media.tenant_id == tenant_id).delete(synchronize_session=False)
        db.query(models.VoucherTemplate).filter(models.VoucherTemplate.tenant_id == tenant_id).delete(synchronize_session=False)
        db.query(models.ConsentTemplate).filter(models.ConsentTemplate.tenant_id == tenant_id).delete(synchronize_session=False)
        
        # Oleada 2: Entidades primarias referenciadas
        db.query(models.Client).filter(models.Client.tenant_id == tenant_id).delete(synchronize_session=False)
        db.query(models.Service).filter(models.Service.tenant_id == tenant_id).delete(synchronize_session=False)
        db.query(models.Location).filter(models.Location.tenant_id == tenant_id).delete(synchronize_session=False)
        
        # Oleada 3: Parametrización e infraestructura del inquilino
        db.query(models.ServiceCategory).filter(models.ServiceCategory.tenant_id == tenant_id).delete(synchronize_session=False)
        db.query(models.ClinicSettings).filter(models.ClinicSettings.tenant_id == tenant_id).delete(synchronize_session=False)
        db.query(models.TimeBlock).filter(models.TimeBlock.tenant_id == tenant_id).delete(synchronize_session=False)
        db.query(models.SiteContent).filter(models.SiteContent.tenant_id == tenant_id).delete(synchronize_session=False)
        db.query(models.SiteNavigation).filter(models.SiteNavigation.tenant_id == tenant_id).delete(synchronize_session=False)
        db.query(models.SiteBlock).filter(models.SiteBlock.tenant_id == tenant_id).delete(synchronize_session=False)
        db.query(models.Profile).filter(models.Profile.tenant_id == tenant_id).delete(synchronize_session=False)
        
        # Oleada 4: Credenciales y cuentas de acceso
        db.query(models.User).filter(models.User.tenant_id == tenant_id).delete(synchronize_session=False)
        
        # Oleada 5: Inquilino Raíz
        db.query(models.Tenant).filter(models.Tenant.id == tenant_id).delete(synchronize_session=False)
        
        db.commit()
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail=f"Fallo en la base de datos al realizar el borrado en cascada: {str(e)}"
        )

    return {
        "success": True,
        "message": f"Inquilino '{tenant_name}' y todas sus dependencias eliminados permanentemente.",
        "deleted_files_count": len(deleted_files)
    }


# ---------------------------------------------------------------------
# ENDPOINTS PARA GESTIÓN DE SUSCRIPCIONES BIZUM (SUPER ADMIN)
# ---------------------------------------------------------------------
@router.get("/subscription-requests", response_model=List[schemas.SuperAdminSubscriptionRequestOut])
def get_all_subscription_requests(
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Obtiene el listado de todas las solicitudes de suscripción Bizum.
    """
    requests = db.query(models.SubscriptionRequest).order_by(models.SubscriptionRequest.created_at.desc()).all()
    results = []
    for req in requests:
        tenant = db.query(models.Tenant).filter(models.Tenant.id == req.tenant_id).first()
        user = db.query(models.User).filter(models.User.id == req.user_id).first()
        
        # Mapeamos a SuperAdminSubscriptionRequestOut
        out_data = schemas.SuperAdminSubscriptionRequestOut.model_validate(req) if hasattr(schemas.SuperAdminSubscriptionRequestOut, "model_validate") else schemas.SuperAdminSubscriptionRequestOut.from_orm(req)
        out_data.tenant_name = tenant.name if tenant else "Desconocido"
        out_data.user_email = user.email if user else "Desconocido"
        results.append(out_data)
        
    return results

class SubscriptionRejectPayload(BaseModel):
    notes: Optional[str] = None

@router.post("/subscription-requests/{request_id}/approve", response_model=schemas.SubscriptionRequestOut)
def approve_subscription_request(
    request_id: str,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Aprueba una solicitud de Bizum, extendiendo la suscripción del tenant al ciclo completo.
    """
    req = db.query(models.SubscriptionRequest).filter(models.SubscriptionRequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Solicitud no encontrada")
        
    if req.status != "submitted" and req.status != "pending":
         raise HTTPException(status_code=400, detail="La solicitud no está en estado pendiente de verificación")
         
    # Actualizar estado de la solicitud
    req.status = "approved"
    req.updated_at = datetime.utcnow()
    
    # Actualizar tenant
    tenant = db.query(models.Tenant).filter(models.Tenant.id == req.tenant_id).first()
    if tenant:
        tenant.plan_type = req.plan_type
        tenant.subscription_status = "active"
        
        # Calcular nueva fecha de expiración
        days = 365 if req.billing_period == "yearly" else 30
        tenant.subscription_expires_at = datetime.utcnow() + timedelta(days=days)
        
    db.commit()
    db.refresh(req)
    return req

@router.post("/subscription-requests/{request_id}/reject", response_model=schemas.SubscriptionRequestOut)
def reject_subscription_request(
    request_id: str,
    payload: SubscriptionRejectPayload,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Rechaza una solicitud de Bizum y suspende de inmediato la cuenta del tenant.
    """
    req = db.query(models.SubscriptionRequest).filter(models.SubscriptionRequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Solicitud no encontrada")
        
    # Actualizar estado de la solicitud
    req.status = "rejected"
    req.notes = payload.notes
    req.updated_at = datetime.utcnow()
    
    # Suspender tenant
    tenant = db.query(models.Tenant).filter(models.Tenant.id == req.tenant_id).first()
    if tenant:
        tenant.subscription_status = "suspended"
        
    db.commit()
    db.refresh(req)
    return req


# ---------------------------------------------------------------------
# MESA DE AYUDA Y ROADMAP (SOPORTE Y SUGERENCIAS)
# ---------------------------------------------------------------------

class SuperAdminTicketMessageOut(BaseModel):
    id: str
    ticket_id: str
    sender_type: str
    sender_name: Optional[str] = None
    message: str
    attachment_url: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class SuperAdminTicketMessageCreate(BaseModel):
    message: str
    attachment_url: Optional[str] = None
    status: Optional[str] = None
    notify_tenant: bool = True


class SuperAdminTicketOut(BaseModel):
    id: str
    tenant_id: str
    tenant_name: str
    tenant_slug: str
    tenant_plan: str
    user_id: Optional[str] = None
    user_email: Optional[str] = None
    user_name: Optional[str] = None
    ticket_type: str
    title: str
    description: str
    priority: str
    status: str
    screen_context: Optional[str] = None
    chat_context: Optional[str] = None
    admin_notes: Optional[str] = None
    unread_for_admin: bool = False
    messages_count: int = 0
    last_message_preview: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class SuperAdminTicketUpdate(BaseModel):
    status: Optional[str] = None
    priority: Optional[str] = None
    admin_notes: Optional[str] = None
    notify_tenant: bool = False


def _send_tenant_ticket_update_email(
    to_email: str,
    clinic_name: str,
    tenant_slug: str,
    ticket_id: str,
    ticket_title: str,
    ticket_type: str,
    new_status: str,
    reply_message: Optional[str] = None,
):
    from ..utils import mailer

    status_labels = {
        "pending": "Pendiente de revisión",
        "in_progress": "En revisión por soporte técnico",
        "planned": "Planificada para próximas mejoras",
        "resolved": "Resuelta / Implementada",
        "closed": "Cerrada",
    }
    status_label = status_labels.get(new_status, new_status)
    is_feature = ticket_type == "feature_request"
    subject = f"[ProBookia] {'Nueva respuesta en tu' if reply_message else 'Actualización de tu'} {'sugerencia' if is_feature else 'ticket'}: {ticket_title}"

    reply_html = ""
    if reply_message and reply_message.strip():
        safe_reply = reply_message.strip().replace("<", "&lt;").replace(">", "&gt;").replace("\n", "<br/>")
        reply_html = f"""
        <div style="background: #FAF9F6; border-left: 3px solid #D4AF37; padding: 14px 16px; border-radius: 10px; margin: 18px 0; font-size: 14px; line-height: 1.6;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #78716c; margin-bottom: 6px;">Respuesta del equipo técnico:</div>
          {safe_reply}
        </div>
        """

    safe_slug = (tenant_slug or "app").strip()
    panel_url = f"https://{safe_slug}.probookia.com/dashboard/support?ticket={ticket_id}" if safe_slug not in ("unknown", "desconocido") else "https://www.probookia.com/dashboard/support"

    html_body = f"""
    <div style="font-family: 'Inter', Arial, sans-serif; background-color: #FAF9F6; padding: 32px 16px; color: #1c1917;">
      <div style="max-width: 580px; margin: 0 auto; background: #ffffff; border: 1px solid #e7e5e4; border-radius: 20px; overflow: hidden;">
        <div style="background: #1d2b58; padding: 24px 28px; color: #ffffff;">
          <div style="font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #ff7a00; font-weight: 700; margin-bottom: 6px;">
            ProBookia · Mesa de Ayuda
          </div>
          <h2 style="margin: 0; font-size: 18px; font-weight: 700;">{ticket_title}</h2>
        </div>
        <div style="padding: 28px; font-size: 14px; line-height: 1.6;">
          <p style="margin-top: 0;">Hola equipo de <strong>{clinic_name}</strong>,</p>
          <p>Estado actual de tu solicitud: <strong style="color: #1d2b58;">{status_label}</strong>.</p>
          {reply_html}
          <div style="margin: 22px 0;">
            <a href="{panel_url}" style="display: inline-block; background: #1d2b58; color: #ffffff; text-decoration: none; padding: 12px 22px; border-radius: 12px; font-size: 13px; font-weight: 600;">
              Ver y responder en mi panel →
            </a>
          </div>
          <p style="color: #78716c; font-size: 12px; margin-bottom: 0;">
            Por favor, responde directamente desde el botón superior para mantener toda la conversación en tu hilo de soporte.
          </p>
        </div>
      </div>
    </div>
    """
    admin_reply_to = os.environ.get("SUPPORT_ADMIN_EMAIL") or "contacto@probookia.com"
    try:
        mailer.send_email(
            to_email=to_email,
            subject=subject,
            body_html=html_body,
            reply_to=admin_reply_to,
        )
    except Exception:
        pass


def _build_superadmin_ticket_out(
    tk: models.SupportTicket,
    tenant_map: dict,
    msg_count: int = 0,
    last_preview: Optional[str] = None,
) -> SuperAdminTicketOut:
    t = tenant_map.get(tk.tenant_id)
    return SuperAdminTicketOut(
        id=tk.id,
        tenant_id=tk.tenant_id,
        tenant_name=t.name if t else "Clínica eliminada",
        tenant_slug=t.slug if t else "unknown",
        tenant_plan=(t.plan_type or "free") if t else "free",
        user_id=tk.user_id,
        user_email=tk.user_email,
        user_name=tk.user_name,
        ticket_type=tk.ticket_type,
        title=tk.title,
        description=tk.description,
        priority=tk.priority,
        status=tk.status,
        screen_context=tk.screen_context,
        chat_context=tk.chat_context,
        admin_notes=tk.admin_notes,
        unread_for_admin=bool(getattr(tk, "unread_for_admin", False)),
        messages_count=msg_count,
        last_message_preview=last_preview,
        created_at=tk.created_at,
        updated_at=tk.updated_at,
    )


@router.get("/tickets", response_model=List[SuperAdminTicketOut])
def get_all_support_tickets(
    ticket_type: Optional[str] = None,
    status: Optional[str] = None,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    """
    Lista todos los tickets e ideas de mejora de todos los tenants para la Mesa de Ayuda Superadmin.
    """
    from sqlalchemy import func
    query = db.query(models.SupportTicket)
    if ticket_type and ticket_type != "all":
        query = query.filter(models.SupportTicket.ticket_type == ticket_type)
    if status and status != "all":
        query = query.filter(models.SupportTicket.status == status)

    tickets = query.order_by(models.SupportTicket.updated_at.desc()).limit(200).all()

    tenants = db.query(models.Tenant).all()
    tenant_map = {t.id: t for t in tenants}

    ticket_ids = [tk.id for tk in tickets]
    counts = {}
    last_preview_map = {}
    if ticket_ids:
        counts = dict(
            db.query(
                models.SupportTicketMessage.ticket_id,
                func.count(models.SupportTicketMessage.id),
            )
            .filter(models.SupportTicketMessage.ticket_id.in_(ticket_ids))
            .group_by(models.SupportTicketMessage.ticket_id)
            .all()
        )
        msgs = (
            db.query(models.SupportTicketMessage)
            .filter(models.SupportTicketMessage.ticket_id.in_(ticket_ids))
            .order_by(models.SupportTicketMessage.created_at.desc())
            .all()
        )
        for m in msgs:
            if m.ticket_id not in last_preview_map:
                prefix = "Tú: " if m.sender_type == "super_admin" else "Cliente: "
                last_preview_map[m.ticket_id] = prefix + (m.message[:80] + ("..." if len(m.message) > 80 else ""))

    return [
        _build_superadmin_ticket_out(
            tk,
            tenant_map,
            msg_count=int(counts.get(tk.id, 0)),
            last_preview=last_preview_map.get(tk.id),
        )
        for tk in tickets
    ]


@router.patch("/tickets/{ticket_id}", response_model=SuperAdminTicketOut)
def update_support_ticket(
    ticket_id: str,
    payload: SuperAdminTicketUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    from sqlalchemy import func
    ticket = db.query(models.SupportTicket).filter(models.SupportTicket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket no encontrado")

    status_changed = payload.status is not None and payload.status != ticket.status
    if payload.status is not None:
        ticket.status = payload.status
    if payload.priority is not None:
        ticket.priority = payload.priority
    if payload.admin_notes is not None:
        ticket.admin_notes = payload.admin_notes

    now = datetime.utcnow()
    ticket.updated_at = now
    if status_changed:
        ticket.unread_for_tenant = True

    tenant = db.query(models.Tenant).filter(models.Tenant.id == ticket.tenant_id).first()
    clinic_name = tenant.name if tenant else "Clínica"
    tenant_slug = tenant.slug if tenant else "unknown"

    should_email = (
        payload.notify_tenant
        and ticket.user_email
        and (
            not ticket.last_tenant_email_at
            or (now - ticket.last_tenant_email_at) >= timedelta(minutes=5)
        )
    )
    if should_email:
        ticket.last_tenant_email_at = now

    db.commit()
    db.refresh(ticket)

    if should_email:
        background_tasks.add_task(
            _send_tenant_ticket_update_email,
            ticket.user_email,
            clinic_name,
            tenant_slug,
            ticket.id,
            ticket.title,
            ticket.ticket_type,
            ticket.status,
            None,  # admin_notes es privado: nunca se envía al cliente
        )

    msg_count = (
        db.query(func.count(models.SupportTicketMessage.id))
        .filter(models.SupportTicketMessage.ticket_id == ticket.id)
        .scalar()
        or 0
    )
    return _build_superadmin_ticket_out(
        ticket,
        {ticket.tenant_id: tenant} if tenant else {},
        msg_count=int(msg_count),
    )


@router.get("/tickets/{ticket_id}/messages", response_model=List[SuperAdminTicketMessageOut])
def get_support_ticket_messages_admin(
    ticket_id: str,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    ticket = db.query(models.SupportTicket).filter(models.SupportTicket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket no encontrado")

    if ticket.unread_for_admin:
        ticket.unread_for_admin = False
        db.commit()

    msgs = (
        db.query(models.SupportTicketMessage)
        .filter(models.SupportTicketMessage.ticket_id == ticket.id)
        .order_by(models.SupportTicketMessage.created_at.asc())
        .all()
    )
    return [
        SuperAdminTicketMessageOut.model_validate(m)
        if hasattr(SuperAdminTicketMessageOut, "model_validate")
        else SuperAdminTicketMessageOut.from_orm(m)
        for m in msgs
    ]


@router.post("/tickets/{ticket_id}/messages", response_model=SuperAdminTicketMessageOut)
def reply_support_ticket_as_admin(
    ticket_id: str,
    payload: SuperAdminTicketMessageCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(database.get_db),
    admin_payload: dict = Depends(verify_super_admin)
):
    ticket = db.query(models.SupportTicket).filter(models.SupportTicket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket no encontrado")

    text = (payload.message or "").strip()
    attachment_url = (payload.attachment_url or "").strip() or None
    if not text and not attachment_url:
        raise HTTPException(status_code=400, detail="Escribe una respuesta o adjunta una imagen.")

    now = datetime.utcnow()
    user_meta = admin_payload.get("user_metadata", {}) or {}
    admin_name = user_meta.get("full_name") or user_meta.get("name") or "Soporte ProBookia"

    msg = models.SupportTicketMessage(
        ticket_id=ticket.id,
        tenant_id=ticket.tenant_id,
        sender_type="super_admin",
        sender_user_id=admin_payload.get("sub"),
        sender_name=admin_name,
        message=text or "Captura adjunta",
        attachment_url=attachment_url[:500] if attachment_url else None,
        created_at=now,
    )
    db.add(msg)

    if payload.status:
        ticket.status = payload.status
    elif ticket.status == "pending":
        ticket.status = "in_progress"

    ticket.unread_for_tenant = True
    ticket.unread_for_admin = False
    ticket.updated_at = now

    should_email = (
        payload.notify_tenant
        and ticket.user_email
        and (
            not ticket.last_tenant_email_at
            or (now - ticket.last_tenant_email_at) >= timedelta(minutes=5)
        )
    )
    if should_email:
        ticket.last_tenant_email_at = now

    db.commit()
    db.refresh(msg)

    if should_email:
        tenant = db.query(models.Tenant).filter(models.Tenant.id == ticket.tenant_id).first()
        clinic_name = tenant.name if tenant else "Clínica"
        tenant_slug = tenant.slug if tenant else "unknown"
        background_tasks.add_task(
            _send_tenant_ticket_update_email,
            ticket.user_email,
            clinic_name,
            tenant_slug,
            ticket.id,
            ticket.title,
            ticket.ticket_type,
            ticket.status,
            msg.message,
        )

    return (
        SuperAdminTicketMessageOut.model_validate(msg)
        if hasattr(SuperAdminTicketMessageOut, "model_validate")
        else SuperAdminTicketMessageOut.from_orm(msg)
    )


