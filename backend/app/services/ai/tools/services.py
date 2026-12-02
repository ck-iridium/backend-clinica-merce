import re
import uuid
import logging
import unicodedata
from typing import Optional

from .... import models, schemas
from ....database import SessionLocal, current_tenant_var
from ..visual_lists import append_visual_list

logger = logging.getLogger("ai_agent_tools_services")

VOICE_TAGS_REGEX = re.compile(r'\[(?:with enthusiasm|fast|fluent|short pause|slower|whispering|cheerful|calm|excited)[^\]]*\]', re.IGNORECASE)

def _sanitize_service_text(val: Optional[str]) -> Optional[str]:
    if not val:
        return val
    cleaned = VOICE_TAGS_REGEX.sub('', val)
    cleaned = re.sub(r'<[^>]*>', '', cleaned)
    return cleaned.strip()

def _normalize_search_string(val: Optional[str]) -> str:
    if not val:
        return ""
    nfkd = unicodedata.normalize('NFKD', val)
    stripped = "".join([c for c in nfkd if not unicodedata.combining(c)])
    clean = re.sub(r'[^a-z0-9\s]', ' ', stripped.lower())
    return re.sub(r'\s+', ' ', clean).strip()


def is_public_web_service(s: models.Service) -> bool:
    """True si el ítem es un servicio (no producto) visible en la web pública y portada."""
    return (s.is_visible_on_web is not False) and (s.is_product is not True)


def service_channel_label(s: models.Service) -> str:
    """Devuelve la etiqueta legible de canal/tipo exactamente como en el panel de Servicios."""
    if s.is_product is True:
        if s.is_visible_on_web is False:
            return "Producto (Solo TPV)"
        if s.is_visible_on_pos is False:
            return "Producto (Solo Web)"
        return "Producto (Web y TPV)"
    if s.is_visible_on_web is False:
        return "Solo TPV (interno, oculto en web)"
    if s.is_visible_on_pos is False:
        return "Solo Web"
    return "Web y TPV"


def resolve_channel_scope(canal: Optional[str]) -> str:
    """Normaliza el filtro de canal solicitado por el agente ('all', 'web', 'web_only', 'pos_only', 'products')."""
    raw = _normalize_search_string(canal or "all")
    if not raw or raw in ("all", "todos", "todo"):
        return "all"
    if raw in ("web", "public", "publico", "publica", "portada", "home", "escaparate", "web y tpv"):
        return "web"
    if raw in ("web only", "solo web", "soloweb", "web_only"):
        return "web_only"
    if raw in ("pos only", "solo tpv", "solotpv", "tpv", "pos", "interno", "internos", "caja", "oculto", "ocultos", "pos_only"):
        return "pos_only"
    if raw in ("products", "producto", "productos", "stock", "tienda"):
        return "products"
    return "all"


def filter_services_by_scope(services: list, scope: str) -> list:
    if scope == "web":
        return [s for s in services if is_public_web_service(s)]
    if scope == "web_only":
        return [s for s in services if is_public_web_service(s) and s.is_visible_on_pos is False]
    if scope == "pos_only":
        return [s for s in services if (s.is_product is not True) and (s.is_visible_on_web is False)]
    if scope == "products":
        return [s for s in services if s.is_product is True]
    return services


def update_service_fields(
    service_slug: str,
    name: Optional[str] = None,
    price: Optional[float] = None,
    duration_minutes: Optional[int] = None,
    description: Optional[str] = None,
    content_html: Optional[str] = None,
    category_name_or_slug: Optional[str] = None,
    image_url: Optional[str] = None,
    is_visible_on_web: Optional[bool] = None,
    is_visible_on_pos: Optional[bool] = None,
) -> str:
    """
    Actualiza campos específicos de un servicio o tratamiento existente en la clínica a partir de su slug, ID o nombre.
    Solo se actualizarán los campos que se pasen con un valor no nulo.

    Args:
        service_slug: El identificador único en formato URL (slug), ID o nombre del servicio a modificar (ej. 'botox', 'coupe-fille-et-garcon-moins-de-6-ans').
        name: Opcional. El nuevo nombre o título comercial para el servicio.
        price: El nuevo precio en euros (€).
        duration_minutes: Duración del tratamiento en minutos.
        description: Breve descripción inspiradora de 1 o 2 párrafos sofisticados en texto plano.
        content_html: Texto comercial largo y detallado formateado en HTML limpio (<p>, <ul>, <li>, <strong>) listo para la web.
        category_name_or_slug: Opcional. El nombre o slug de la nueva categoría a la cual reasignar este servicio.
        image_url: Opcional. La nueva dirección URL de la imagen del servicio.
        is_visible_on_web: Opcional. True para mostrarlo en la web pública y portada; False para ocultarlo en web (Solo TPV).
        is_visible_on_pos: Opcional. True para mostrarlo en el TPV de cobro; False para ocultarlo en TPV (Solo Web).
    """
    db = SessionLocal()
    try:
        tenant_id = current_tenant_var.get()
        if not tenant_id:
            return "Error: No se ha podido resolver el identificador del inquilino (tenant_id)."

        raw_search = service_slug.strip()
        service = None

        # 1. Búsqueda por ID (ej. si viene de DOM como svc-content-<UUID>)
        clean_id = re.sub(r'^svc-(?:content|title|pricing|desc|media)-', '', raw_search, flags=re.IGNORECASE).strip()
        try:
            uuid.UUID(clean_id)
            service = db.query(models.Service).filter(
                models.Service.tenant_id == tenant_id,
                models.Service.id == clean_id
            ).first()
        except (ValueError, TypeError):
            pass

        # 2. Si viene como URL (ej. /tratamientos/categoria/slug-tratamiento)
        url_slug_candidate = raw_search.lstrip('/')
        if 'tratamientos/' in url_slug_candidate or 'services/' in url_slug_candidate:
            url_slug_candidate = url_slug_candidate.split('/')[-1]

        if not service:
            service = db.query(models.Service).filter(
                models.Service.tenant_id == tenant_id,
                models.Service.slug == url_slug_candidate
            ).first()

        # 3. Búsqueda inteligente por tokens y normalización en memoria
        if not service:
            all_services = db.query(models.Service).filter(
                models.Service.tenant_id == tenant_id
            ).all()

            norm_target = _normalize_search_string(raw_search)
            norm_cand = _normalize_search_string(url_slug_candidate)
            target_tokens = set(norm_target.split())

            # A. Slug normalizado
            for s in all_services:
                s_norm_slug = _normalize_search_string(s.slug or "")
                if s_norm_slug and (s_norm_slug == norm_cand or s_norm_slug == norm_target):
                    service = s
                    break

            # B. Nombre normalizado exacto
            if not service:
                for s in all_services:
                    s_norm_name = _normalize_search_string(s.name)
                    if s_norm_name and s_norm_name == norm_target:
                        service = s
                        break

            # C. Puntuación de solapamiento de tokens (para nombres con signos como + o / o acentos)
            if not service and target_tokens:
                best_score = 0
                best_match = None
                meaningful_target = {t for t in target_tokens if len(t) > 1} or target_tokens
                for s in all_services:
                    s_tokens = set(_normalize_search_string(s.name).split())
                    meaningful_s = {t for t in s_tokens if len(t) > 1} or s_tokens
                    common = meaningful_target.intersection(meaningful_s)
                    score = len(common)
                    if score > best_score:
                        best_score = score
                        best_match = s

                if best_match and best_score >= 1:
                    service = best_match

        if not service:
            return f"Error: No se encontró ningún servicio que coincida con '{service_slug}' en esta clínica."

        updated_parts = []
        if name is not None:
            clean_name = _sanitize_service_text(name)
            if clean_name:
                old_name = service.name
                service.name = clean_name
                new_slug = re.sub(r'[^a-z0-9]+', '-', clean_name.lower()).strip('-')
                col = db.query(models.Service).filter(
                    models.Service.tenant_id == tenant_id,
                    models.Service.slug == new_slug,
                    models.Service.id != service.id
                ).first()
                if not col and new_slug:
                    service.slug = new_slug
                updated_parts.append(f"nombre de '{old_name}' a '{clean_name}'")

        if price is not None:
            service.price = price
            updated_parts.append(f"precio a {price}€")
        if duration_minutes is not None:
            service.duration_minutes = duration_minutes
            updated_parts.append(f"duración a {duration_minutes} min")
        if is_visible_on_web is not None:
            service.is_visible_on_web = bool(is_visible_on_web)
            updated_parts.append("visible en web pública" if is_visible_on_web else "oculto en web pública (Solo TPV)")
        if is_visible_on_pos is not None:
            service.is_visible_on_pos = bool(is_visible_on_pos)
            updated_parts.append("visible en TPV" if is_visible_on_pos else "oculto en TPV")
        if description is not None:
            clean_desc = _sanitize_service_text(description)
            service.description = clean_desc
            updated_parts.append("descripción corta actualizada")
        if content_html is not None:
            service.content_html = content_html
            updated_parts.append("contenido detallado HTML actualizado")
        if image_url is not None:
            resolved_img = image_url.strip() if image_url else ""
            if resolved_img:
                img_lower = resolved_img.lower()
                if any(k in img_lower for k in ["last", "ultima", "última", "reciente", "generada", "media"]):
                    latest_media = db.query(models.Media).filter(
                        models.Media.tenant_id == tenant_id,
                        models.Media.file_type == 'image'
                    ).order_by(models.Media.created_at.desc()).first()
                    if latest_media and latest_media.url:
                        logger.info(f"Asignando última imagen de medios a servicio '{service.name}': {latest_media.url}")
                        resolved_img = latest_media.url
                elif resolved_img.startswith("http"):
                    filename = resolved_img.split("/")[-1].split("?")[0]
                    media_record = db.query(models.Media).filter(
                        models.Media.tenant_id == tenant_id,
                        models.Media.filename == filename
                    ).first()
                    if not media_record and filename.startswith("ai_"):
                        latest_media = db.query(models.Media).filter(
                            models.Media.tenant_id == tenant_id,
                            models.Media.file_type == 'image'
                        ).order_by(models.Media.created_at.desc()).first()
                        if latest_media and latest_media.url:
                            logger.info(f"Auto-corrección de imagen alucinada '{resolved_img}' a última imagen real '{latest_media.url}' en servicio '{service.name}'")
                            resolved_img = latest_media.url
            service.image_url = resolved_img or None
            updated_parts.append("imagen del servicio actualizada")

        if category_name_or_slug is not None:
            # Buscar la categoría
            category = db.query(models.ServiceCategory).filter(
                models.ServiceCategory.tenant_id == tenant_id,
                models.ServiceCategory.slug == category_name_or_slug
            ).first()

            if not category:
                category = db.query(models.ServiceCategory).filter(
                    models.ServiceCategory.tenant_id == tenant_id,
                    models.ServiceCategory.name.ilike(f"%{category_name_or_slug}%")
                ).first()

            if not category:
                converted_slug = re.sub(r'[^a-z0-9]+', '-', category_name_or_slug.lower()).strip('-')
                category = db.query(models.ServiceCategory).filter(
                    models.ServiceCategory.tenant_id == tenant_id,
                    models.ServiceCategory.slug == converted_slug
                ).first()

            if category:
                service.category_id = category.id
                updated_parts.append(f"categoría cambiada a '{category.name}'")
            else:
                # Crear categoría al vuelo
                cat_slug = re.sub(r'[^a-z0-9]+', '-', category_name_or_slug.lower()).strip('-')
                new_cat = models.ServiceCategory(
                    id=str(uuid.uuid4()),
                    tenant_id=tenant_id,
                    name=category_name_or_slug,
                    slug=cat_slug,
                    is_active=True
                )
                db.add(new_cat)
                db.flush()
                service.category_id = new_cat.id
                updated_parts.append(f"categoría al vuelo '{category_name_or_slug}' creada y asociada")

        if not updated_parts:
            return "No se ha proporcionado ningún campo válido para actualizar."

        db.commit()
        cat_slug = service.category.slug if service.category else 'general'
        service_url = f"/tratamientos/{cat_slug}/{service.slug}"
        return f"Éxito: El servicio '{service.name}' ha sido actualizado correctamente ({', '.join(updated_parts)}). [SERVICE_URL: {service_url}]"
    except Exception as e:
        db.rollback()
        logger.error(f"Error al actualizar servicio {service_slug} para tenant {current_tenant_var.get()}: {e}")
        return f"Error al actualizar el servicio: {str(e)}"
    finally:
        db.close()


def create_new_service(
    name: str,
    price: float,
    duration_minutes: int,
    description: Optional[str] = None,
    category_name_or_slug: Optional[str] = None,
    image_url: Optional[str] = None,
    is_visible_on_web: bool = True,
    is_visible_on_pos: bool = True,
    is_product: bool = False,
) -> str:
    """
    Crea y registra un nuevo servicio, tarifa TPV o producto en el catálogo oficial del negocio.
    Si se proporciona una categoría (por nombre o slug), se asociará directamente de forma robusta.

    Args:
        name: El nombre legible del servicio (ej. 'Peeling Químico', 'Masaje Relajante').
        price: Precio base del tratamiento en euros (€).
        duration_minutes: Duración del tratamiento en minutos.
        description: Breve descripción inspiradora de la experiencia.
        category_name_or_slug: Opcional. El nombre o slug de la categoría a la cual asignar este servicio.
        image_url: Opcional. La dirección URL de la imagen principal del servicio.
        is_visible_on_web: True (por defecto) si se muestra al público en la web/portada; False si es Solo TPV interno.
        is_visible_on_pos: True (por defecto) si se cobra en TPV; False si es Solo Web.
        is_product: True si es un producto físico de venta, False (por defecto) si es un servicio.
    """
    db = SessionLocal()
    try:
        tenant_id = current_tenant_var.get()
        if not tenant_id:
            return "Error: No se ha podido resolver el identificador del inquilino (tenant_id)."

        slug = re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')

        # Buscar duplicado
        existing = db.query(models.Service).filter(
            models.Service.tenant_id == tenant_id,
            models.Service.slug == slug
        ).first()

        if existing:
            return f"Error: Ya existe un servicio en tu catálogo con el nombre o slug '{name}'."

        category_id = None
        category_msg = ""
        if category_name_or_slug:
            # Buscar categoría por slug
            category = db.query(models.ServiceCategory).filter(
                models.ServiceCategory.tenant_id == tenant_id,
                models.ServiceCategory.slug == category_name_or_slug
            ).first()

            if not category:
                # Buscar por coincidencia parcial de nombre
                category = db.query(models.ServiceCategory).filter(
                    models.ServiceCategory.tenant_id == tenant_id,
                    models.ServiceCategory.name.ilike(f"%{category_name_or_slug}%")
                ).first()

            if not category:
                # Convertir espacios en guiones y buscar
                converted_slug = re.sub(r'[^a-z0-9]+', '-', category_name_or_slug.lower()).strip('-')
                category = db.query(models.ServiceCategory).filter(
                    models.ServiceCategory.tenant_id == tenant_id,
                    models.ServiceCategory.slug == converted_slug
                ).first()

            if category:
                category_id = category.id
                category_msg = f" y asociado a la categoría '{category.name}'"
            else:
                # Crear categoría al vuelo para máxima fluidez de importación
                cat_slug = re.sub(r'[^a-z0-9]+', '-', category_name_or_slug.lower()).strip('-')
                new_cat = models.ServiceCategory(
                    id=str(uuid.uuid4()),
                    tenant_id=tenant_id,
                    name=category_name_or_slug,
                    slug=cat_slug,
                    is_active=True
                )
                db.add(new_cat)
                db.flush()
                category_id = new_cat.id
                category_msg = f" y asociado a la nueva categoría creada al vuelo '{category_name_or_slug}'"

        new_service = models.Service(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            category_id=category_id,
            name=name,
            slug=slug,
            price=price,
            duration_minutes=duration_minutes,
            description=description or "Tratamiento genérico en clínica. Sin especificaciones adicionales.",
            image_url=image_url,
            is_active=True,
            is_visible_on_web=bool(is_visible_on_web),
            is_visible_on_pos=bool(is_visible_on_pos),
            is_product=bool(is_product),
        )

        db.add(new_service)
        db.commit()
        return f"Éxito: Se ha creado el nuevo servicio '{name}' con precio de {price}€ y duración de {duration_minutes} minutos correctamente{category_msg}."
    except Exception as e:
        db.rollback()
        logger.error(f"Error en create_new_service para tenant {current_tenant_var.get()}: {e}")
        return f"Error al crear el nuevo servicio: {str(e)}"
    finally:
        db.close()


def move_service_to_category(
    service_slug: str,
    category_slug: str
) -> str:
    """
    Mueve un tratamiento o servicio a una categoría específica utilizando sus respectivos slugs o nombres aproximados.
    
    Args:
        service_slug: El slug único o nombre del tratamiento/servicio que deseas mover (ej. 'botox', 'masaje-relajante').
        category_slug: El slug único o nombre de la categoría de destino (ej. 'medicina-estetica', 'masajes').
    """
    db = SessionLocal()
    try:
        tenant_id = current_tenant_var.get()
        if not tenant_id:
            return "Error: No se ha podido resolver el identificador del inquilino (tenant_id)."
            
        # 1. Buscar el servicio de forma ultra-robusta (slug, nombre exacto, o parcial)
        service = db.query(models.Service).filter(
            models.Service.tenant_id == tenant_id,
            models.Service.slug == service_slug
        ).first()
        
        if not service:
            # Buscar por nombre exacto (case-insensitive)
            service = db.query(models.Service).filter(
                models.Service.tenant_id == tenant_id,
                models.Service.name.ilike(service_slug)
            ).first()
            
        if not service:
            # Búsqueda parcial por nombre
            service = db.query(models.Service).filter(
                models.Service.tenant_id == tenant_id,
                models.Service.name.ilike(f"%{service_slug}%")
            ).first()
            
        if not service:
            # Convertir espacios en guiones
            import re
            converted_slug = re.sub(r'[^a-z0-9]+', '-', service_slug.lower()).strip('-')
            service = db.query(models.Service).filter(
                models.Service.tenant_id == tenant_id,
                models.Service.slug == converted_slug
            ).first()
            
        if not service:
            return f"Error: No se encontró ningún servicio que coincida con '{service_slug}' en esta clínica."
            
        # 2. Buscar la categoría de destino de forma ultra-robusta
        category = db.query(models.ServiceCategory).filter(
            models.ServiceCategory.tenant_id == tenant_id,
            models.ServiceCategory.slug == category_slug
        ).first()
        
        if not category:
            # Búsqueda aproximada por nombre
            category = db.query(models.ServiceCategory).filter(
                models.ServiceCategory.tenant_id == tenant_id,
                models.ServiceCategory.name.ilike(f"%{category_slug}%")
            ).first()
            
        if not category:
            # Convertir espacios en guiones
            import re
            converted_slug = re.sub(r'[^a-z0-9]+', '-', category_slug.lower()).strip('-')
            category = db.query(models.ServiceCategory).filter(
                models.ServiceCategory.tenant_id == tenant_id,
                models.ServiceCategory.slug == converted_slug
            ).first()
            
        if not category:
            return f"Error: No se encontró la categoría '{category_slug}'."
            
        # 3. Asignar la categoría al servicio
        service.category_id = category.id
        db.commit()
        
        return f"Éxito: El servicio '{service.name}' ha sido movido correctamente a la categoría '{category.name}'."
    except Exception as e:
        db.rollback()
        logger.error(f"Error al mover servicio {service_slug} a categoría {category_slug}: {e}")
        return f"Error al mover el servicio: {str(e)}"
    finally:
        db.close()


def get_uncategorized_services_and_categories() -> str:
    """
    Obtiene el listado de servicios que no tienen categoría asignada (o están en la categoría por defecto 'General')
    así como el listado de todas las categorías disponibles en la clínica para poder recomendar traslados.
    """
    db = SessionLocal()
    try:
        tenant_id = current_tenant_var.get()
        if not tenant_id:
            return "Error: No se ha podido resolver el identificador del inquilino (tenant_id)."

        # 1. Obtener todas las categorías
        categories = db.query(models.ServiceCategory).filter(
            models.ServiceCategory.tenant_id == tenant_id,
            models.ServiceCategory.is_active == True
        ).all()

        cat_list = [f"- {c.name} (slug: {c.slug})" for c in categories]
        cat_str = "\n".join(cat_list) if cat_list else "Ninguna categoría creada aún."

        # 2. Obtener servicios activos sin categoría (category_id es None)
        uncategorized_services = db.query(models.Service).filter(
            models.Service.tenant_id == tenant_id,
            models.Service.is_active == True,
            models.Service.category_id == None
        ).all()

        # También buscar servicios en una categoría llamada 'general' o 'General'
        general_cat = db.query(models.ServiceCategory).filter(
            models.ServiceCategory.tenant_id == tenant_id,
            models.ServiceCategory.name.ilike("general")
        ).first()

        if general_cat:
            services_in_general = db.query(models.Service).filter(
                models.Service.tenant_id == tenant_id,
                models.Service.is_active == True,
                models.Service.category_id == general_cat.id
            ).all()
            # Unir listas
            uncategorized_services.extend(services_in_general)

        # Quitar duplicados por ID
        seen = set()
        unique_services = []
        for s in uncategorized_services:
            if s.id not in seen:
                seen.add(s.id)
                unique_services.append(s)

        srv_list = [f"- {s.name} (slug: {s.slug}, canal: {service_channel_label(s)})" for s in unique_services]
        srv_str = "\n".join(srv_list) if srv_list else "Todos los servicios ya están categorizados correctamente."

        return (
            f"--- CATEGORÍAS DISPONIBLES ---\n{cat_str}\n\n"
            f"--- SERVICIOS EN CATEGORÍA GENERAL O SIN ASIGNAR ---\n{srv_str}"
        )
    except Exception as e:
        logger.error(f"Error en get_uncategorized_services_and_categories: {e}")
        return f"Error al consultar servicios y categorías: {str(e)}"
    finally:
        db.close()


def build_service_visual_items(services: list, cat_map: dict) -> list:
    """Construye los ítems estructurados de servicios para renderizado visual sin TTS."""
    visual_items = []
    for s in services:
        cat_name = cat_map.get(s.category_id, "General")
        dur_txt = f"{s.duration_minutes} min" if s.duration_minutes else None
        sub_parts = [cat_name]
        if dur_txt:
            sub_parts.append(dur_txt)
        channel_short = service_channel_label(s).split(" (")[0]
        visual_items.append({
            "id": str(s.id),
            "title": s.name,
            "subtitle": " · ".join(sub_parts),
            "badge": f"{s.price}€" if s.price is not None else None,
            "secondary_badge": channel_short,
            "action_url": f"/dashboard/services?edit={s.slug or s.id}",
            "action_prompt": f"Quiero consultar o editar el servicio '{s.name}'",
        })
    return visual_items


def list_all_services(canal: str = "all", mostrar_en_chat: bool = False) -> str:
    """
    Obtiene el listado y el desglose exacto del catálogo activo separando claramente:
    - Servicios visibles en la Web Pública y Portada ('web': incluye 'Web y TPV' y 'Solo Web', excluye 'Solo TPV' y 'Productos').
    - Servicios internos exclusivos para cobrar en caja/agenda ('pos_only' / 'Solo TPV', ocultos en la web pública).
    - Productos físicos con stock ('products').

    Args:
        canal: Filtro de canal opcional:
            - 'web' (o 'portada', 'publico'): SOLO servicios visibles al público en la web/portada.
            - 'web_only': SOLO servicios marcados como 'Solo Web'.
            - 'pos_only' (o 'tpv'): SOLO servicios internos marcados como 'Solo TPV' (ocultos en web).
            - 'products': SOLO productos físicos.
            - 'all' (por defecto): Devuelve el resumen completo separado por canales.
        mostrar_en_chat: Si es True, adjunta una tarjeta visual interactiva con el listado completo en el chat (sin leerlo por voz). Úsalo siempre que el usuario pida que le listes o muestres los servicios.
    """
    db = SessionLocal()
    try:
        tenant_id = current_tenant_var.get()
        if not tenant_id:
            return "Error: No se ha podido resolver el identificador del inquilino (tenant_id)."

        services = db.query(models.Service).filter(
            models.Service.tenant_id == tenant_id,
            models.Service.is_active == True
        ).all()

        if not services:
            return "No hay ningún servicio ni producto activo registrado todavía."

        categories = db.query(models.ServiceCategory).filter(
            models.ServiceCategory.tenant_id == tenant_id
        ).all()
        cat_map = {c.id: c.name for c in categories}

        scope = resolve_channel_scope(canal)
        web_services = [s for s in services if is_public_web_service(s)]
        web_and_pos = [s for s in web_services if s.is_visible_on_pos is not False]
        web_only = [s for s in web_services if s.is_visible_on_pos is False]
        pos_only_services = [s for s in services if (s.is_product is not True) and (s.is_visible_on_web is False)]
        products = [s for s in services if s.is_product is True]

        # Leer configuración de portada (Home) para dar contexto exacto si pregunta por la portada
        site_content = db.query(models.SiteContent).filter(
            models.SiteContent.tenant_id == tenant_id
        ).first()
        featured_summary = "Bloque 'Servicios Destacados en Portada': desactivado."
        categories_mosaic_summary = "Bloque 'Mosaico de Categorías en Portada': desactivado (se muestran las secciones por categoría con servicios visibles en web)."
        if site_content:
            f_cfg = site_content.featured_services_config or {}
            if isinstance(f_cfg, dict) and f_cfg.get("enabled"):
                raw_ids = f_cfg.get("service_ids") or f_cfg.get("selected_services_ids") or []
                id_set = {str(x).strip().lower() for x in raw_ids}
                matched_feat = [s.name for s in web_services if str(s.id).strip().lower() in id_set]
                if not matched_feat and web_services:
                    matched_feat = [s.name for s in web_services[:4]]
                featured_summary = (
                    f"Bloque 'Servicios Destacados en Portada': ACTIVADO "
                    f"({len(matched_feat)} destacado(s): {', '.join(matched_feat) if matched_feat else 'ninguno'})."
                )
            c_cfg = site_content.categories_catalog_config or {}
            if isinstance(c_cfg, dict) and c_cfg.get("enabled"):
                hide_ind = bool(c_cfg.get("hide_individual_sections"))
                categories_mosaic_summary = (
                    "Bloque 'Mosaico de Categorías en Portada': ACTIVADO"
                    + (" (secciones individuales de categorías ocultas en Home)." if hide_ind else " (se muestran también secciones individuales de categorías).")
                )

        header_lines = [
            "RESUMEN REAL DEL CATÁLOGO ACTIVO (NO MEZCLAR CANALES):",
            f"- Servicios visibles en Web Pública / Portada (los que ven los clientes): {len(web_services)} "
            f"(Web y TPV: {len(web_and_pos)} | Solo Web: {len(web_only)})",
            f"- Servicios internos Solo TPV (ocultos en Web/Portada, solo para cobrar en TPV/Agenda): {len(pos_only_services)}",
            f"- Productos físicos (tienda/TPV): {len(products)}",
            f"- Total de ítems activos en panel (servicios + tarifas TPV + productos): {len(services)}",
            f"- Portada (Home): {featured_summary} {categories_mosaic_summary}",
        ]

        def _fmt_service(s: models.Service) -> str:
            cat_name = cat_map.get(s.category_id, "General")
            return (
                f"- {s.name} [Canal: {service_channel_label(s)}] "
                f"(slug: '{s.slug}', precio: {s.price}€, duración: {s.duration_minutes} min, categoría: '{cat_name}')"
            )

        filtered = filter_services_by_scope(services, scope)
        if mostrar_en_chat and filtered:
            scope_titles_ui = {
                "web": "Servicios visibles en Web Pública",
                "web_only": "Servicios Solo Web",
                "pos_only": "Tarifas internas Solo TPV",
                "products": "Productos físicos",
                "all": "Catálogo completo activo",
            }
            append_visual_list(
                title=scope_titles_ui.get(scope, "Catálogo de servicios"),
                summary=f"{len(filtered)} elemento(s)",
                kind="services",
                items=build_service_visual_items(filtered, cat_map),
            )

        if scope != "all":
            scope_titles = {
                "web": "SERVICIOS VISIBLES EN WEB PÚBLICA Y PORTADA",
                "web_only": "SERVICIOS SOLO WEB",
                "pos_only": "SERVICIOS INTERNOS SOLO TPV (OCULTOS EN WEB)",
                "products": "PRODUCTOS FÍSICOS",
            }
            section_lines = [f"\n--- {scope_titles.get(scope, 'CATÁLOGO')} ({len(filtered)}) ---"]
            if not filtered:
                section_lines.append("(Ninguno en este canal)")
            else:
                section_lines.extend(_fmt_service(s) for s in filtered)
            return "\n".join(header_lines + section_lines)

        sections = []
        if web_services:
            sections.append(f"\n--- SERVICIOS VISIBLES EN WEB PÚBLICA Y PORTADA ({len(web_services)}) ---")
            sections.extend(_fmt_service(s) for s in web_services)
        else:
            sections.append("\n--- SERVICIOS VISIBLES EN WEB PÚBLICA Y PORTADA (0) ---\n(Ningún servicio visible en la web pública actualmente)")

        if pos_only_services:
            sections.append(f"\n--- SERVICIOS INTERNOS SOLO TPV - OCULTOS EN WEB ({len(pos_only_services)}) ---")
            sections.extend(_fmt_service(s) for s in pos_only_services)

        if products:
            sections.append(f"\n--- PRODUCTOS FÍSICOS ({len(products)}) ---")
            sections.extend(_fmt_service(s) for s in products)

        return "\n".join(header_lines + sections)
    except Exception as e:
        logger.error(f"Error en list_all_services: {e}")
        return f"Error al listar los servicios: {str(e)}"
    finally:
        db.close()
