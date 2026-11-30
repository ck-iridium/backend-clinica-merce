import logging

logger = logging.getLogger("ai_agent_tools_support")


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
