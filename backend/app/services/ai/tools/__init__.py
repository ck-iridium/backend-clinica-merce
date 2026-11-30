from .landing import (
    update_landing_config,
    get_hero_slides,
    add_hero_slide,
    update_hero_slide,
    delete_hero_slide,
    update_hero_slider_settings,
    set_storefront_layout,
    create_custom_page_and_nav_link,
    update_featured_categories,
    get_page_blocks,
    add_block_to_page,
    add_section_to_page,
    set_section_columns,
    update_page_details,
    delete_custom_page,
    update_page_block,
    update_page_block_properties,
    update_featured_services_config,
    update_categories_catalog_config,
    reorder_home_sections
)
from .branding import update_tenant_branding
from .services import (
    update_service_fields, 
    create_new_service, 
    move_service_to_category, 
    get_uncategorized_services_and_categories,
    list_all_services
)
from .categories import (
    create_new_category,
    list_all_categories,
    list_services_in_category
)
from .appointments import get_daily_appointments
from .help import consultar_manual_ayuda
from .images import generar_imagen, generar_imagen_servicio
from .support import preparar_ticket_soporte, consultar_mis_tickets

# Lista de herramientas unificada disponible para Gemini
AGENT_TOOLS = [
    get_hero_slides,
    add_hero_slide,
    update_hero_slide,
    delete_hero_slide,
    update_hero_slider_settings,
    update_landing_config, 
    set_storefront_layout,
    create_custom_page_and_nav_link,
    update_featured_categories,
    get_page_blocks,
    add_block_to_page,
    add_section_to_page,
    set_section_columns,
    update_page_details,
    delete_custom_page,
    update_page_block,
    update_page_block_properties,
    update_featured_services_config,
    update_categories_catalog_config,
    reorder_home_sections,
    update_tenant_branding,
    update_service_fields, 
    get_daily_appointments, 
    create_new_service, 
    move_service_to_category, 
    get_uncategorized_services_and_categories,
    create_new_category,
    list_all_categories,
    list_services_in_category,
    list_all_services,
    consultar_manual_ayuda,
    generar_imagen,
    generar_imagen_servicio,
    preparar_ticket_soporte,
    consultar_mis_tickets
]
