import os
import json
import base64
import logging
from datetime import datetime, timedelta
from typing import Optional, List
import jwt
from fastapi import APIRouter, Depends, HTTPException, Header, BackgroundTasks
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import desc, func

from .. import database, models
from ..utils import mailer

logger = logging.getLogger("support_tickets")

router = APIRouter(
    prefix="/api/support",
    tags=["support"],
)

EMAIL_COOLDOWN_MINUTES = 5


class SupportTicketCreate(BaseModel):
    ticket_type: str = "bug"  # 'bug' | 'feature_request' | 'question'
    title: str
    description: str
    priority: str = "medium"  # 'low' | 'medium' | 'high' | 'urgent'
    screen_context: Optional[str] = None
    chat_context: Optional[str] = None
    user_email: Optional[str] = None
    user_name: Optional[str] = None


class SupportTicketMessageCreate(BaseModel):
    message: str
    attachment_url: Optional[str] = None


class SupportTicketMessageOut(BaseModel):
    id: str
    ticket_id: str
    sender_type: str
    sender_name: Optional[str] = None
    message: str
    attachment_url: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class SupportTicketOut(BaseModel):
    id: str
    tenant_id: str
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
    unread_for_tenant: bool = False
    messages_count: int = 0
    last_message_preview: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class SupportTicketDetailOut(SupportTicketOut):
    messages: List[SupportTicketMessageOut] = []


def _decode_and_verify_jwt(authorization: Optional[str]) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="No autorizado: Falta token de sesión Bearer.")

    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(status_code=401, detail="No autorizado: Token vacío.")

    jwt_secret = os.environ.get("SUPABASE_JWT_SECRET", "").strip()
    try:
        if jwt_secret:
            payload = jwt.decode(
                token,
                jwt_secret,
                algorithms=["HS256"],
                options={"verify_aud": False},
            )
        else:
            # Decodificación verificando estructura y caducidad si SUPABASE_JWT_SECRET no está configurado
            payload = jwt.decode(
                token,
                options={"verify_signature": False, "verify_exp": True},
            )
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Tu sesión ha caducado. Vuelve a iniciar sesión.")
    except Exception as exc:
        raise HTTPException(status_code=401, detail=f"Token de sesión inválido: {exc}")

    return payload


def _verify_tenant_session(
    authorization: Optional[str],
    tenant_id: str,
    db: Session,
) -> dict:
    payload = _decode_and_verify_jwt(authorization)
    app_meta = payload.get("app_metadata", {}) or {}
    user_meta = payload.get("user_metadata", {}) or {}

    jwt_role = (app_meta.get("role") or user_meta.get("role") or "").lower().strip()
    user_id = payload.get("sub")
    email = (payload.get("email") or user_meta.get("email") or "").strip().lower()
    full_name = user_meta.get("full_name") or user_meta.get("name")
    token_tenant_id = app_meta.get("tenant_id") or payload.get("tenant_id")

    if jwt_role == "super_admin":
        return {
            "user_id": user_id,
            "email": email,
            "name": full_name or "Superadmin (Modo Soporte)",
            "role": "super_admin",
            "is_super_admin": True,
        }

    # Verificar pertenencia real del usuario al tenant en DB (User o Profile) o en metadatos del JWT
    db_user = None
    db_profile = None
    if user_id:
        db_user = (
            db.query(models.User)
            .filter(models.User.id == user_id, models.User.tenant_id == tenant_id)
            .first()
        )
        db_profile = (
            db.query(models.Profile)
            .filter(models.Profile.id == user_id, models.Profile.tenant_id == tenant_id)
            .first()
        )
    if not db_user and email:
        db_user = (
            db.query(models.User)
            .filter(func.lower(models.User.email) == email, models.User.tenant_id == tenant_id)
            .first()
        )
    if not db_profile and email:
        db_profile = (
            db.query(models.Profile)
            .filter(func.lower(models.Profile.email) == email, models.Profile.tenant_id == tenant_id)
            .first()
        )

    if not db_user and not db_profile and token_tenant_id != tenant_id:
        raise HTTPException(status_code=403, detail="Acceso denegado a los tickets de esta clínica.")

    resolved_role = (
        (db_profile.role if db_profile and db_profile.role else None)
        or (db_user.role if db_user and db_user.role else None)
        or jwt_role
        or "especialista"
    ).lower().strip()

    resolved_name = (
        (db_profile.full_name if db_profile and db_profile.full_name else None)
        or full_name
    )

    return {
        "user_id": (db_profile.id if db_profile else None) or (db_user.id if db_user else None) or user_id,
        "email": (db_profile.email if db_profile and db_profile.email else None) or (db_user.email if db_user else None) or email,
        "name": resolved_name,
        "role": resolved_role,
        "is_super_admin": False,
    }


def _send_admin_ticket_email(
    ticket_id: str,
    ticket_type: str,
    title: str,
    description: str,
    priority: str,
    clinic_name: str,
    tenant_slug: str,
    plan_type: str,
    user_name: Optional[str],
    user_email: Optional[str],
    screen_context: Optional[str],
    is_reply: bool = False,
):
    admin_email = os.environ.get("SUPPORT_ADMIN_EMAIL") or "contacto@probookia.com"
    is_feature = ticket_type == "feature_request"
    if is_reply:
        badge_label = "💬 NUEVA RESPUESTA DEL CLIENTE"
        badge_bg = "#E0F2FE"
        badge_color = "#0369A1"
        subject = f"[ProBookia Respuesta] {clinic_name}: {title}"
    else:
        badge_label = "💡 SUGERENCIA DE MEJORA" if is_feature else "🚨 INCIDENCIA TÉCNICA"
        badge_bg = "#FEF3C7" if is_feature else "#FFE4E6"
        badge_color = "#92400E" if is_feature else "#9F1239"
        subject = f"[ProBookia {'Sugerencia' if is_feature else 'Soporte'}] {clinic_name}: {title}"

    safe_desc = (description or "").replace("<", "&lt;").replace(">", "&gt;").replace("\n", "<br/>")
    safe_title = (title or "").replace("<", "&lt;").replace(">", "&gt;")

    html_body = f"""
    <div style="font-family: 'Inter', Arial, sans-serif; background-color: #FAF9F6; padding: 32px 16px; color: #1c1917;">
      <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e7e5e4; border-radius: 20px; overflow: hidden; box-shadow: 0 10px 30px rgba(0,0,0,0.04);">
        <div style="background: #1d2b58; padding: 24px 28px; color: #ffffff;">
          <div style="font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #ff7a00; font-weight: 700; margin-bottom: 6px;">
            ProBookia · Mesa de Ayuda
          </div>
          <h1 style="margin: 0; font-size: 20px; font-weight: 700;">{safe_title}</h1>
        </div>
        <div style="padding: 28px;">
          <div style="display: inline-block; padding: 6px 12px; border-radius: 999px; font-size: 11px; font-weight: 700; background: {badge_bg}; color: {badge_color}; margin-bottom: 18px;">
            {badge_label} · Prioridad: {priority.upper()}
          </div>

          <div style="background: #FAF9F6; border: 1px solid #e7e5e4; border-radius: 14px; padding: 16px; margin-bottom: 20px; font-size: 14px; line-height: 1.6;">
            {safe_desc}
          </div>

          <table style="width: 100%; font-size: 13px; border-collapse: collapse; margin-bottom: 24px;">
            <tr>
              <td style="padding: 6px 0; color: #78716c; width: 140px;">Clínica / Tenant:</td>
              <td style="padding: 6px 0; font-weight: 600;">{clinic_name} (<code>{tenant_slug}</code>)</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #78716c;">Plan Actual:</td>
              <td style="padding: 6px 0; font-weight: 600; text-transform: uppercase;">{plan_type}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #78716c;">Usuario:</td>
              <td style="padding: 6px 0;">{user_name or 'Usuario'} ({user_email or 'sin email'})</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #78716c;">Pantalla:</td>
              <td style="padding: 6px 0;"><code>{screen_context or 'No especificada'}</code></td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #78716c;">ID Ticket:</td>
              <td style="padding: 6px 0;"><code>{ticket_id}</code></td>
            </tr>
          </table>

          <a href="https://www.probookia.com/super-admin" style="display: inline-block; background: #1d2b58; color: #ffffff; text-decoration: none; padding: 12px 22px; border-radius: 12px; font-size: 13px; font-weight: 600;">
            Abrir en Superadmin →
          </a>
        </div>
      </div>
    </div>
    """
    try:
        mailer.send_email(
            to_email=admin_email,
            subject=subject,
            body_html=html_body,
            reply_to=user_email or None,
        )
    except Exception as exc:
        logger.warning(f"No se pudo enviar email de notificación de ticket {ticket_id}: {exc}")


def _build_ticket_out(
    tk: models.SupportTicket,
    msg_count: int = 0,
    last_preview: Optional[str] = None,
) -> SupportTicketOut:
    return SupportTicketOut(
        id=tk.id,
        tenant_id=tk.tenant_id,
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
        unread_for_tenant=bool(getattr(tk, "unread_for_tenant", False)),
        messages_count=msg_count,
        last_message_preview=last_preview,
        created_at=tk.created_at,
        updated_at=tk.updated_at,
    )


@router.post("/tickets", response_model=SupportTicketOut)
def create_support_ticket(
    payload: SupportTicketCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(database.get_db),
    authorization: Optional[str] = Header(None),
):
    tenant_id = database.current_tenant_var.get()
    if not tenant_id:
        raise HTTPException(status_code=400, detail="Falta el identificador de inquilino (tenant_id).")

    session_user = _verify_tenant_session(authorization, tenant_id, db)

    title = (payload.title or "").strip()
    description = (payload.description or "").strip()
    if not title or not description:
        raise HTTPException(status_code=400, detail="El título y la descripción son obligatorios.")

    valid_types = {"bug", "feature_request", "question"}
    t_type = (payload.ticket_type or "bug").lower().strip()
    if t_type not in valid_types:
        t_type = "bug"

    valid_priorities = {"low", "medium", "high", "urgent"}
    prio = (payload.priority or "medium").lower().strip()
    if prio not in valid_priorities:
        prio = "medium"

    resolved_email = payload.user_email or session_user.get("email")
    resolved_name = payload.user_name or session_user.get("name")

    if not resolved_email:
        admin_user = db.query(models.User).filter(
            models.User.tenant_id == tenant_id,
            models.User.role == "admin",
        ).first()
        if admin_user:
            resolved_email = admin_user.email

    now = datetime.utcnow()
    ticket = models.SupportTicket(
        tenant_id=tenant_id,
        user_id=session_user.get("user_id"),
        user_email=resolved_email,
        user_name=resolved_name,
        ticket_type=t_type,
        title=title[:200],
        description=description,
        priority=prio,
        status="pending",
        screen_context=payload.screen_context[:255] if payload.screen_context else None,
        chat_context=payload.chat_context,
        unread_for_tenant=False,
        unread_for_admin=True,
        last_admin_email_at=now,
    )
    db.add(ticket)
    db.commit()
    db.refresh(ticket)

    tenant = db.query(models.Tenant).filter(models.Tenant.id == tenant_id).first()
    settings = db.query(models.ClinicSettings).filter(models.ClinicSettings.tenant_id == tenant_id).first()
    clinic_name = (settings.clinic_name if settings and settings.clinic_name else None) or (tenant.name if tenant else "Clínica")
    tenant_slug = tenant.slug if tenant else "desconocido"
    plan_type = tenant.plan_type if tenant else "free"

    background_tasks.add_task(
        _send_admin_ticket_email,
        ticket.id,
        ticket.ticket_type,
        ticket.title,
        ticket.description,
        ticket.priority,
        clinic_name,
        tenant_slug,
        plan_type,
        ticket.user_name,
        ticket.user_email,
        ticket.screen_context,
        False,
    )

    return _build_ticket_out(ticket, msg_count=0, last_preview=None)


@router.get("/tickets/unread-count")
def get_unread_support_tickets_count(
    db: Session = Depends(database.get_db),
    authorization: Optional[str] = Header(None),
):
    tenant_id = database.current_tenant_var.get()
    if not tenant_id:
        raise HTTPException(status_code=400, detail="Falta el identificador de inquilino (tenant_id).")

    session_user = _verify_tenant_session(authorization, tenant_id, db)

    query = db.query(func.count(models.SupportTicket.id)).filter(
        models.SupportTicket.tenant_id == tenant_id,
        models.SupportTicket.unread_for_tenant == True,
    )
    if session_user["role"] == "especialista" and not session_user["is_super_admin"]:
        if session_user.get("user_id"):
            query = query.filter(models.SupportTicket.user_id == session_user["user_id"])
        else:
            return {"unread_count": 0}

    return {"unread_count": int(query.scalar() or 0)}


@router.get("/tickets", response_model=List[SupportTicketOut])
def list_my_support_tickets(
    db: Session = Depends(database.get_db),
    authorization: Optional[str] = Header(None),
):
    tenant_id = database.current_tenant_var.get()
    if not tenant_id:
        raise HTTPException(status_code=400, detail="Falta el identificador de inquilino (tenant_id).")

    session_user = _verify_tenant_session(authorization, tenant_id, db)

    query = db.query(models.SupportTicket).filter(models.SupportTicket.tenant_id == tenant_id)
    if session_user["role"] == "especialista" and not session_user["is_super_admin"]:
        if session_user.get("user_id"):
            query = query.filter(models.SupportTicket.user_id == session_user["user_id"])
        else:
            return []

    tickets = query.order_by(desc(models.SupportTicket.updated_at)).limit(50).all()
    if not tickets:
        return []

    ticket_ids = [t.id for t in tickets]
    counts = dict(
        db.query(
            models.SupportTicketMessage.ticket_id,
            func.count(models.SupportTicketMessage.id),
        )
        .filter(models.SupportTicketMessage.ticket_id.in_(ticket_ids))
        .group_by(models.SupportTicketMessage.ticket_id)
        .all()
    )

    last_messages = (
        db.query(models.SupportTicketMessage)
        .filter(models.SupportTicketMessage.ticket_id.in_(ticket_ids))
        .order_by(desc(models.SupportTicketMessage.created_at))
        .all()
    )
    last_preview_map = {}
    for m in last_messages:
        if m.ticket_id not in last_preview_map:
            prefix = "Soporte: " if m.sender_type == "super_admin" else "Tú: "
            last_preview_map[m.ticket_id] = prefix + (m.message[:90] + ("..." if len(m.message) > 90 else ""))

    return [
        _build_ticket_out(
            tk,
            msg_count=int(counts.get(tk.id, 0)),
            last_preview=last_preview_map.get(tk.id),
        )
        for tk in tickets
    ]


def _get_authorized_ticket(
    ticket_id: str,
    tenant_id: str,
    session_user: dict,
    db: Session,
) -> models.SupportTicket:
    ticket = (
        db.query(models.SupportTicket)
        .filter(
            models.SupportTicket.id == ticket_id,
            models.SupportTicket.tenant_id == tenant_id,
        )
        .first()
    )
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket no encontrado.")

    if session_user["role"] == "especialista" and not session_user["is_super_admin"]:
        if not session_user.get("user_id") or ticket.user_id != session_user["user_id"]:
            raise HTTPException(status_code=403, detail="No tienes permiso para acceder a este ticket.")

    return ticket


@router.get("/tickets/{ticket_id}", response_model=SupportTicketDetailOut)
def get_support_ticket_detail(
    ticket_id: str,
    db: Session = Depends(database.get_db),
    authorization: Optional[str] = Header(None),
):
    tenant_id = database.current_tenant_var.get()
    if not tenant_id:
        raise HTTPException(status_code=400, detail="Falta el identificador de inquilino (tenant_id).")

    session_user = _verify_tenant_session(authorization, tenant_id, db)
    ticket = _get_authorized_ticket(ticket_id, tenant_id, session_user, db)

    # Marcar como leído para el tenant solo si NO es el superadmin impersonando
    if ticket.unread_for_tenant and not session_user["is_super_admin"]:
        ticket.unread_for_tenant = False
        db.commit()
        db.refresh(ticket)

    msgs = (
        db.query(models.SupportTicketMessage)
        .filter(models.SupportTicketMessage.ticket_id == ticket.id)
        .order_by(models.SupportTicketMessage.created_at.asc())
        .all()
    )

    last_preview = None
    if msgs:
        last = msgs[-1]
        prefix = "Soporte: " if last.sender_type == "super_admin" else "Tú: "
        last_preview = prefix + (last.message[:90] + ("..." if len(last.message) > 90 else ""))

    base = _build_ticket_out(ticket, msg_count=len(msgs), last_preview=last_preview)
    return SupportTicketDetailOut(
        **base.dict(),
        messages=[
            SupportTicketMessageOut.model_validate(m)
            if hasattr(SupportTicketMessageOut, "model_validate")
            else SupportTicketMessageOut.from_orm(m)
            for m in msgs
        ],
    )


@router.post("/tickets/{ticket_id}/messages", response_model=SupportTicketMessageOut)
def reply_support_ticket_as_tenant(
    ticket_id: str,
    payload: SupportTicketMessageCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(database.get_db),
    authorization: Optional[str] = Header(None),
):
    tenant_id = database.current_tenant_var.get()
    if not tenant_id:
        raise HTTPException(status_code=400, detail="Falta el identificador de inquilino (tenant_id).")

    session_user = _verify_tenant_session(authorization, tenant_id, db)
    ticket = _get_authorized_ticket(ticket_id, tenant_id, session_user, db)

    text = (payload.message or "").strip()
    attachment_url = (payload.attachment_url or "").strip() or None
    if not text and not attachment_url:
        raise HTTPException(status_code=400, detail="Escribe un mensaje o adjunta una imagen.")

    now = datetime.utcnow()
    msg = models.SupportTicketMessage(
        ticket_id=ticket.id,
        tenant_id=tenant_id,
        sender_type="tenant",
        sender_user_id=session_user.get("user_id"),
        sender_name=session_user.get("name") or ticket.user_name or "Equipo de Clínica",
        message=text or "Captura adjunta",
        attachment_url=attachment_url[:500] if attachment_url else None,
        created_at=now,
    )
    db.add(msg)

    ticket.unread_for_admin = True
    ticket.unread_for_tenant = False
    ticket.updated_at = now
    if ticket.status in ("resolved", "closed"):
        ticket.status = "in_progress"

    should_email = (
        not ticket.last_admin_email_at
        or (now - ticket.last_admin_email_at) >= timedelta(minutes=EMAIL_COOLDOWN_MINUTES)
    )
    if should_email:
        ticket.last_admin_email_at = now

    db.commit()
    db.refresh(msg)

    if should_email:
        tenant = db.query(models.Tenant).filter(models.Tenant.id == tenant_id).first()
        settings = db.query(models.ClinicSettings).filter(models.ClinicSettings.tenant_id == tenant_id).first()
        clinic_name = (settings.clinic_name if settings and settings.clinic_name else None) or (tenant.name if tenant else "Clínica")
        tenant_slug = tenant.slug if tenant else "desconocido"
        plan_type = tenant.plan_type if tenant else "free"
        background_tasks.add_task(
            _send_admin_ticket_email,
            ticket.id,
            ticket.ticket_type,
            ticket.title,
            msg.message,
            ticket.priority,
            clinic_name,
            tenant_slug,
            plan_type,
            msg.sender_name,
            session_user.get("email") or ticket.user_email,
            ticket.screen_context,
            True,
        )

    return (
        SupportTicketMessageOut.model_validate(msg)
        if hasattr(SupportTicketMessageOut, "model_validate")
        else SupportTicketMessageOut.from_orm(msg)
    )
