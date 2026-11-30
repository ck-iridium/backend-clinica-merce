import os
import json
import base64
import logging
from datetime import datetime
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Header, BackgroundTasks
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import desc

from .. import database, models
from ..utils import mailer

logger = logging.getLogger("support_tickets")

router = APIRouter(
    prefix="/api/support",
    tags=["support"],
)


class SupportTicketCreate(BaseModel):
    ticket_type: str = "bug"  # 'bug' | 'feature_request' | 'question'
    title: str
    description: str
    priority: str = "medium"  # 'low' | 'medium' | 'high' | 'urgent'
    screen_context: Optional[str] = None
    chat_context: Optional[str] = None
    user_email: Optional[str] = None
    user_name: Optional[str] = None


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
    admin_notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


def _extract_user_from_jwt(authorization: Optional[str]) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        return {}
    token = authorization.split(" ")[1]
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return {}
        payload_b64 = parts[1] + "=" * ((4 - len(parts[1]) % 4) % 4)
        payload = json.loads(base64.b64decode(payload_b64).decode("utf-8"))
        user_meta = payload.get("user_metadata", {}) or {}
        return {
            "user_id": payload.get("sub"),
            "email": payload.get("email") or user_meta.get("email"),
            "name": user_meta.get("full_name") or user_meta.get("name"),
        }
    except Exception:
        return {}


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
):
    admin_email = os.environ.get("SUPPORT_ADMIN_EMAIL") or "contacto@probookia.com"
    is_feature = ticket_type == "feature_request"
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
            Abrir en Superadmin para Impersonar →
          </a>
        </div>
      </div>
    </div>
    """
    try:
        mailer.send_email(to_email=admin_email, subject=subject, body_html=html_body)
    except Exception as exc:
        logger.warning(f"No se pudo enviar email de notificación de ticket {ticket_id}: {exc}")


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

    jwt_info = _extract_user_from_jwt(authorization)
    resolved_email = payload.user_email or jwt_info.get("email")
    resolved_name = payload.user_name or jwt_info.get("name")

    # Si no viene email en JWT ni en payload, intentamos buscar el admin principal del tenant
    if not resolved_email:
        admin_user = db.query(models.User).filter(
            models.User.tenant_id == tenant_id,
            models.User.role == "admin",
        ).first()
        if admin_user:
            resolved_email = admin_user.email

    ticket = models.SupportTicket(
        tenant_id=tenant_id,
        user_id=jwt_info.get("user_id"),
        user_email=resolved_email,
        user_name=resolved_name,
        ticket_type=t_type,
        title=title[:200],
        description=description,
        priority=prio,
        status="pending",
        screen_context=payload.screen_context[:255] if payload.screen_context else None,
        chat_context=payload.chat_context,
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
    )

    return ticket


@router.get("/tickets", response_model=List[SupportTicketOut])
def list_my_support_tickets(db: Session = Depends(database.get_db)):
    tenant_id = database.current_tenant_var.get()
    if not tenant_id:
        raise HTTPException(status_code=400, detail="Falta el identificador de inquilino (tenant_id).")

    return (
        db.query(models.SupportTicket)
        .filter(models.SupportTicket.tenant_id == tenant_id)
        .order_by(desc(models.SupportTicket.created_at))
        .limit(50)
        .all()
    )
