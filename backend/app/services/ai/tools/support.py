import logging
from .... import models
from ....database import SessionLocal, current_tenant_var

logger = logging.getLogger("ai_agent_tools_support")


def consultar_mis_tickets() -> str:
    """
    Consulta los últimos tickets de soporte técnico y sugerencias de mejoras enviadas por este centro,
    junto con su estado actual y la última respuesta del equipo técnico si existe.
    Úsala cuando el usuario pregunte cómo va su ticket, si le han respondido, o el estado de sus sugerencias.
    """
    db = SessionLocal()
    try:
        tenant_id = current_tenant_var.get()
        if not tenant_id:
            return "Error: No se pudo identificar el centro."

        tickets = (
            db.query(models.SupportTicket)
            .filter(models.SupportTicket.tenant_id == tenant_id)
            .order_by(models.SupportTicket.updated_at.desc())
            .limit(8)
            .all()
        )
        if not tickets:
            return "Este centro aún no ha enviado ningún ticket ni sugerencia de mejora."

        status_labels = {
            "pending": "Pendiente de revisión",
            "in_progress": "En revisión técnica",
            "planned": "Planificada en Roadmap",
            "resolved": "Resuelta / Implementada",
            "closed": "Cerrada",
        }

        lines = ["Últimos tickets y sugerencias del centro:"]
        for tk in tickets:
            tipo = "Sugerencia" if tk.ticket_type == "feature_request" else "Incidencia"
            estado = status_labels.get(tk.status, tk.status)
            unread = " [CON RESPUESTA NUEVA]" if getattr(tk, "unread_for_tenant", False) else ""
            last_admin_msg = (
                db.query(models.SupportTicketMessage)
                .filter(
                    models.SupportTicketMessage.ticket_id == tk.id,
                    models.SupportTicketMessage.sender_type == "super_admin",
                )
                .order_by(models.SupportTicketMessage.created_at.desc())
                .first()
            )
            extra = f" | Última respuesta de soporte: '{last_admin_msg.message[:140]}'" if last_admin_msg else ""
            lines.append(f"- [{tipo}] '{tk.title}' -> Estado: {estado}{unread}{extra}")

        lines.append("Puedes indicar al usuario que vea el hilo completo o responda en /dashboard/support.")
        return "\n".join(lines)
    except Exception as exc:
        logger.error(f"Error consultando tickets en Copilot: {exc}")
        return "No se pudieron consultar los tickets en este momento."
    finally:
        db.close()


def preparar_ticket_soporte(
    tipo: str,
    titulo: str,
    descripcion: str,
    prioridad: str = "medium"
) -> str:
    """
    Prepara un borrador de ticket de soporte técnico o sugerencia de nueva funcionalidad
    para que el usuario lo revise y confirme antes de enviarlo al equipo técnico y al fundador.

    Úsala OBLIGATORIAMENTE cuando:
    - El usuario reporte un fallo, bug, error técnico o problema que no se resuelve con los manuales.
    - El usuario solicite o sugiera una funcionalidad, integración o mejora que ProBookia aún no tiene implementada.
    - El usuario pida hablar con soporte técnico humano.

    Parámetros:
    - tipo: 'bug' (incidencia técnica, fallo o duda que requiere revisión humana) o 'feature_request' (sugerencia de mejora o funcionalidad nueva que falta).
    - titulo: Título breve, claro y descriptivo del problema o sugerencia (máximo 80 caracteres).
    - descripcion: Resumen claro y estructurado de lo que ocurre o lo que el usuario necesita.
    - prioridad: 'low', 'medium', 'high' o 'urgent'. Para bugs bloqueantes usa 'high' o 'urgent'; para sugerencias usa 'medium'.
    """
    t_type = (tipo or "bug").lower().strip()
    if t_type not in ("bug", "feature_request", "question"):
        t_type = "feature_request" if "suger" in t_type or "feature" in t_type or "mejora" in t_type else "bug"

    prio = (prioridad or "medium").lower().strip()
    if prio not in ("low", "medium", "high", "urgent"):
        prio = "medium"

    logger.info(f"Borrador de ticket preparado: tipo={t_type}, titulo={titulo}, prioridad={prio}")
    return (
        f"Borrador preparado correctamente ({t_type}: '{titulo}'). "
        "El panel mostrará la tarjeta interactiva al usuario para que la revise y pulse Confirmar. "
        "Responde al usuario con 1 frase breve y cercana indicándole que revise los datos de la tarjeta de abajo y pulse Confirmar para enviarlo al equipo."
    )
