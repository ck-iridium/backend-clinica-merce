import re
import uuid
import logging
from typing import Optional

from .... import models, schemas
from ....database import SessionLocal, current_tenant_var
from .services import (
    filter_services_by_scope,
    is_public_web_service,
    resolve_channel_scope,
    service_channel_label,
)

logger = logging.getLogger("ai_agent_tools_categories")

def create_new_category(
    name: str,
    description: Optional[str] = None,
    image_url: Optional[str] = None
) -> str:
    """
    Crea una nueva categoría de tratamientos/servicios en la base de datos de la clínica.
    
    Args:
        name: El nombre legible de la categoría (ej. 'Medicina Estética', 'Corporales').
        description: Una descripción opcional sobre qué tratamientos incluye esta categoría.
        image_url: Opcional. La dirección URL de la imagen de portada de la categoría.
    """
    db = SessionLocal()
    try:
        tenant_id = current_tenant_var.get()
        if not tenant_id:
            return "Error: No se ha podido resolver el identificador del inquilino (tenant_id)."
            
        # Generar slug único
        slug = re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')
        
        # Verificar duplicado
        existing = db.query(models.ServiceCategory).filter(
            models.ServiceCategory.tenant_id == tenant_id,
            models.ServiceCategory.slug == slug
        ).first()
        
        if existing:
            return f"Error: Ya existe una categoría con el nombre o slug '{name}'."
            
        new_cat = models.ServiceCategory(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            name=name,
            slug=slug,
            description=description,
            image_url=image_url,
            is_active=True
        )
        db.add(new_cat)
        db.commit()
        return f"Éxito: Se ha creado correctamente la nueva categoría '{name}' con el slug '{slug}'."
    except Exception as e:
        db.rollback()
        logger.error(f"Error al crear categoría {name}: {e}")
        return f"Error al crear la categoría: {str(e)}"
    finally:
        db.close()


def list_all_categories() -> str:
    """
    Obtiene la lista completa de todas las categorías activas registradas en el negocio,
    indicando cuántos servicios visibles en la Web Pública/Portada tiene cada una frente a los internos Solo TPV o Productos.
    """
    db = SessionLocal()
    try:
        tenant_id = current_tenant_var.get()
        if not tenant_id:
            return "Error: No se ha podido resolver el identificador del inquilino (tenant_id)."

        categories = db.query(models.ServiceCategory).filter(
            models.ServiceCategory.tenant_id == tenant_id,
            models.ServiceCategory.is_active == True
        ).order_by(models.ServiceCategory.order_index).all()

        if not categories:
            return "No hay ninguna categoría registrada en este negocio todavía."

        active_services = db.query(models.Service).filter(
            models.Service.tenant_id == tenant_id,
            models.Service.is_active == True
        ).all()

        result = ["Categorías activas (las categorías sin servicios visibles en web NO aparecen en la web pública/portada):"]
        for c in categories:
            cat_svcs = [s for s in active_services if s.category_id == c.id]
            web_count = sum(1 for s in cat_svcs if is_public_web_service(s))
            pos_only_count = sum(1 for s in cat_svcs if (s.is_product is not True) and (s.is_visible_on_web is False))
            prod_count = sum(1 for s in cat_svcs if s.is_product is True)
            web_status = "Visible en Web/Portada" if web_count > 0 else "Oculta en Web (sin servicios web)"
            desc = f" - Desc: {c.description}" if c.description else ""
            result.append(
                f"- {c.name} (slug: '{c.slug}', {web_status}: {web_count} en web, {pos_only_count} Solo TPV, {prod_count} productos){desc}"
            )

        return "\n".join(result)
    except Exception as e:
        logger.error(f"Error en list_all_categories: {e}")
        return f"Error al listar las categorías: {str(e)}"
    finally:
        db.close()


def list_services_in_category(category_slug: str, canal: str = "all") -> str:
    """
    Lista los servicios o tratamientos que pertenecen a una categoría específica utilizando su slug o nombre aproximado,
    separando los visibles en la web pública de los internos Solo TPV o productos.

    Args:
        category_slug: El slug o nombre de la categoría a consultar (ej. 'medicina-estetica', 'faciales', 'secados').
        canal: Filtro opcional ('all', 'web', 'web_only', 'pos_only', 'products').
    """
    db = SessionLocal()
    try:
        tenant_id = current_tenant_var.get()
        if not tenant_id:
            return "Error: No se ha podido resolver el identificador del inquilino (tenant_id)."

        # 1. Buscar la categoría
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
            return f"Error: No se encontró la categoría '{category_slug}'."

        # 2. Buscar servicios asociados
        services = db.query(models.Service).filter(
            models.Service.tenant_id == tenant_id,
            models.Service.category_id == category.id,
            models.Service.is_active == True
        ).all()

        if not services:
            return f"La categoría '{category.name}' no tiene ningún servicio o tratamiento activo asignado actualmente."

        scope = resolve_channel_scope(canal)
        web_count = sum(1 for s in services if is_public_web_service(s))
        pos_only_count = sum(1 for s in services if (s.is_product is not True) and (s.is_visible_on_web is False))
        prod_count = sum(1 for s in services if s.is_product is True)

        filtered = filter_services_by_scope(services, scope)
        result = [
            f"Categoría '{category.name}': {web_count} visible(s) en Web Pública, {pos_only_count} Solo TPV (ocultos en web), {prod_count} producto(s)."
        ]
        if not filtered:
            result.append(f"(No hay ítems en el canal '{scope}' dentro de esta categoría)")
            return "\n".join(result)

        for s in filtered:
            result.append(
                f"- {s.name} [Canal: {service_channel_label(s)}] "
                f"(slug: '{s.slug}', precio: {s.price}€, duración: {s.duration_minutes} min)"
            )

        return "\n".join(result)
    except Exception as e:
        logger.error(f"Error en list_services_in_category para {category_slug}: {e}")
        return f"Error al listar los servicios de la categoría: {str(e)}"
    finally:
        db.close()
