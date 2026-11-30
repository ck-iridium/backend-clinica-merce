import uuid
from sqlalchemy import Column, String, Text, Boolean, Integer, Numeric, DateTime, Date, ForeignKey, Float, UniqueConstraint, JSON
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship
from datetime import datetime
from .database import Base

class Tenant(Base):
    __tablename__ = "tenants"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name = Column(String, nullable=False)
    slug = Column(String, unique=True, index=True, nullable=False)
    stripe_customer_id = Column(String, nullable=True)
    subscription_status = Column(String, default="active")
    stripe_subscription_id = Column(String, nullable=True)
    plan_type = Column(String, default="free", nullable=False)
    subscription_expires_at = Column(DateTime, nullable=True)
    custom_monthly_price = Column(Numeric(10, 2), nullable=True)
    billing_mode = Column(String, default="stripe", nullable=False)
    billing_interval = Column(String, default="monthly", nullable=False)
    billing_notes = Column(Text, nullable=True)
    custom_domain = Column(String, nullable=True)
    ai_trial_queries_used = Column(Integer, default=0, nullable=False)
    ai_daily_actions_used = Column(Integer, default=0, nullable=False)
    ai_last_action_date = Column(Date, nullable=True)
    ai_monthly_images_used = Column(Integer, default=0, nullable=False)
    ai_trial_images_used = Column(Integer, default=0, nullable=False)
    ai_images_reset_at = Column(DateTime, nullable=True)
    ai_unlimited = Column(Boolean, default=False, nullable=True)
    ai_bonus_images = Column(Integer, default=0, nullable=False)
    ai_bonus_daily_actions = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

class User(Base):
    __tablename__ = "users"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    role = Column(String, default="client")
    email_verified = Column(Boolean, default=False, nullable=False)
    last_session_id = Column(String, nullable=True)
    last_session_iat = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

class Profile(Base):
    __tablename__ = "profiles"
    id = Column(String(36), primary_key=True)
    tenant_id = Column(String(36), ForeignKey("tenants.id"), primary_key=True, nullable=False, index=True)
    full_name = Column(String, nullable=True)
    avatar_url = Column(String, nullable=True)
    role = Column(String, nullable=True)
    email = Column(String, nullable=True)
    status = Column(String, nullable=True)
    receive_email_appointments = Column(Boolean, default=True)
    receive_agenda_reminders = Column(Boolean, default=True)
    # Soporte para Modo Mostrador TPV & Fichaje
    pin_code_hash = Column(String(128), nullable=True)
    auth_mode = Column(String(20), default="email") # "email" | "pin_only"
    is_counter_operator = Column(Boolean, default=True)
    bound_device_id = Column(String(255), nullable=True) # Identificador único del móvil personal vinculado
    pin_failed_attempts = Column(Integer, default=0)
    pin_locked_until = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

class Client(Base):
    __tablename__ = "clients"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=True)
    name = Column(String, index=True)
    first_name = Column(String, nullable=True, index=True)
    last_name = Column(String, nullable=True, index=True)
    email = Column(String, index=True, nullable=True)
    phone = Column(String)
    dni = Column(String, nullable=True)
    address = Column(String, nullable=True)
    client_latitude = Column(Float, nullable=True)
    client_longitude = Column(Float, nullable=True)
    client_postal_code = Column(String, nullable=True)
    client_city = Column(String, nullable=True)
    
    # Service Address (Principal)
    service_address = Column(String, nullable=True)
    service_postal_code = Column(String, nullable=True)
    service_city = Column(String, nullable=True)
    service_latitude = Column(Float, nullable=True)
    service_longitude = Column(Float, nullable=True)
    
    # Billing Address (Optional)
    billing_name = Column(String, nullable=True)
    billing_nif = Column(String, nullable=True)
    billing_address = Column(String, nullable=True)
    billing_postal_code = Column(String, nullable=True)
    billing_city = Column(String, nullable=True)
    
    # Dynamic Sector-specific data
    sector_metadata = Column(JSONB, default=dict, nullable=True)
    
    medical_history = Column(Text, nullable=True)
    allergies = Column(Text, nullable=True)
    phone2 = Column(String, nullable=True)
    gender = Column(String, nullable=True)
    birth_date = Column(String, nullable=True)
    technical_notes = Column(Text, nullable=True)
    raw_history = Column(Text, nullable=True)
    color_formulas = Column(JSONB, default=list, nullable=True)
    preferred_language = Column(String, default="es")
    is_verified = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint('tenant_id', 'email', name='uq_clients_tenant_email'),
    )
    
    # Relationships
    user = relationship("User", foreign_keys=[user_id])
    appointments = relationship("Appointment", back_populates="client")
    vouchers = relationship("Voucher", back_populates="client")
    consents = relationship("Consent", back_populates="client")

class VerificationCode(Base):
    __tablename__ = "verification_codes"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    client_id = Column(String(36), ForeignKey("clients.id"), nullable=False, index=True)
    appointment_id = Column(String(36), ForeignKey("appointments.id"), nullable=True, index=True)
    code = Column(String(6), nullable=False)
    target_email = Column(String, nullable=False)
    attempts = Column(Integer, default=0)
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    client = relationship("Client")
    appointment = relationship("Appointment")

class Consent(Base):
    __tablename__ = "consents"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    client_id = Column(String(36), ForeignKey("clients.id"), nullable=False)
    document_type = Column(String, nullable=False)
    document_title = Column(String, nullable=False)
    document_body = Column(Text, nullable=False)
    signature_b64 = Column(Text, nullable=False)
    signed_at = Column(DateTime, default=datetime.utcnow)
    
    client = relationship("Client", back_populates="consents")

class ConsentTemplate(Base):
    __tablename__ = "consent_templates"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    body_text = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class ServiceCategory(Base):
    __tablename__ = "service_categories"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    name = Column(String, nullable=False)
    slug = Column(String(255), nullable=True, index=True)
    description = Column(Text, nullable=True)
    seo_description = Column(Text, nullable=True)
    image_url = Column(String, nullable=True)
    is_active = Column(Boolean, default=True)
    order_index = Column(Integer, default=0)
    translations = Column(JSONB, default=dict, nullable=True)
    layout_preferences = Column(JSONB, default=dict, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint('tenant_id', 'slug', name='uq_service_categories_tenant_slug'),
        UniqueConstraint('tenant_id', 'name', name='uq_service_categories_tenant_name'),
    )

    services = relationship("Service", back_populates="category")

class Service(Base):
    __tablename__ = "services"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    category_id = Column(String(36), ForeignKey("service_categories.id"), nullable=True)
    name = Column(String, nullable=False)
    slug = Column(String(255), nullable=True, index=True)
    description = Column(Text, nullable=True)
    content_html = Column(Text, nullable=True)
    duration_minutes = Column(Integer, nullable=False)
    price = Column(Numeric(10, 2), nullable=False)
    is_active = Column(Boolean, default=True)
    is_featured = Column(Boolean, default=False)
    is_product = Column(Boolean, default=False, nullable=True)
    is_visible_on_web = Column(Boolean, default=True, nullable=True)
    is_visible_on_pos = Column(Boolean, default=True, nullable=True)
    track_stock = Column(Boolean, default=False, nullable=True)
    cost_price = Column(Numeric(10, 2), nullable=True)
    sku = Column(String, nullable=True)
    stock = Column(Integer, nullable=True)
    supplier = Column(String, nullable=True)
    supplier_code = Column(String, nullable=True)
    min_stock = Column(Integer, nullable=True)
    stock_unit = Column(String, default="uds", nullable=True)
    unit_content = Column(Float, nullable=True)
    cost_discount = Column(Float, nullable=True)
    ticket_name = Column(String, nullable=True)
    image_url = Column(String, nullable=True)
    video_url = Column(String, nullable=True)
    seo_title = Column(String, nullable=True)
    seo_description = Column(Text, nullable=True)
    seo_keywords = Column(String, nullable=True)
    layout_preferences = Column(JSONB, default=dict, nullable=True)
    requires_deposit = Column(Boolean, default=False)
    deposit_amount = Column(Numeric(10, 2), nullable=True)
    translations = Column(JSONB, default=dict, nullable=True)
    allowed_modality = Column(String, default="clinic") # "clinic", "home", "both"
    required_resource_id = Column(String(36), ForeignKey("location_resources.id"), nullable=True, index=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint('tenant_id', 'slug', name='uq_services_tenant_slug'),
    )

    # Relationships
    category = relationship("ServiceCategory", back_populates="services")
    voucher_templates = relationship("VoucherTemplate", back_populates="service")
    required_resource = relationship("LocationResource")

class VoucherTemplate(Base):
    __tablename__ = "voucher_templates"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    name = Column(String, nullable=False)
    service_id = Column(String(36), ForeignKey("services.id"), nullable=False)
    total_sessions = Column(Integer, nullable=False)
    price = Column(Numeric(10, 2), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    service = relationship("Service", back_populates="voucher_templates")

class Location(Base):
    __tablename__ = "locations"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    name = Column(String, nullable=False)
    slug = Column(String(100), nullable=True, index=True)
    address = Column(Text, nullable=False)
    phone = Column(String, nullable=True)
    email = Column(String, nullable=True)
    is_active = Column(Boolean, default=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    max_concurrent_appointments = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint('tenant_id', 'slug', name='uq_locations_tenant_slug'),
    )

    tenant = relationship("Tenant")
    resources = relationship("LocationResource", back_populates="location", cascade="all, delete-orphan")

class LocationResource(Base):
    __tablename__ = "location_resources"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    location_id = Column(String(36), ForeignKey("locations.id"), nullable=False, index=True)
    name = Column(String(100), nullable=False)
    quantity = Column(Integer, default=1, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    tenant = relationship("Tenant")
    location = relationship("Location", back_populates="resources")

class StaffSchedule(Base):
    __tablename__ = "staff_schedules"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    staff_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    location_id = Column(String(36), ForeignKey("locations.id"), nullable=False, index=True)
    day_of_week = Column(Integer, nullable=True) # 1 = Monday ... 7 = Sunday
    specific_date = Column(Date, nullable=True)
    start_time = Column(String(5), nullable=False) # e.g. "09:00"
    end_time = Column(String(5), nullable=False) # e.g. "19:30"
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    tenant = relationship("Tenant")
    staff = relationship("User", foreign_keys=[staff_id])
    location = relationship("Location", foreign_keys=[location_id])

class Appointment(Base):
    __tablename__ = "appointments"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    client_id = Column(String(36), ForeignKey("clients.id"), nullable=False)
    service_id = Column(String(36), ForeignKey("services.id"), nullable=False)
    staff_id = Column(String(36), ForeignKey("users.id"), nullable=True, index=True)
    location_id = Column(String(36), ForeignKey("locations.id"), nullable=True, index=True)
    start_time = Column(DateTime, nullable=False)
    end_time = Column(DateTime, nullable=False)
    status = Column(String, default="pending") # pending, confirmed, completed, cancelled, awaiting_payment
    payment_status = Column(String, default="pending") # pending, awaiting_payment, deposit_paid, fully_paid, refunded
    stripe_payment_intent_id = Column(String, nullable=True)
    stripe_checkout_session_id = Column(String, nullable=True)
    notes = Column(Text, nullable=True)
    reminder_sent = Column(Boolean, default=False)
    service_modality = Column(String, default="clinic") # "clinic", "home"
    resource_id = Column(String(36), ForeignKey("location_resources.id"), nullable=True, index=True)
    client_address = Column(String, nullable=True)
    client_latitude = Column(Float, nullable=True)
    client_longitude = Column(Float, nullable=True)
    client_postal_code = Column(String, nullable=True)
    client_city = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    
    client = relationship("Client", back_populates="appointments")
    service = relationship("Service")
    staff = relationship("User", foreign_keys=[staff_id])
    location = relationship("Location")
    resource = relationship("LocationResource", foreign_keys=[resource_id])

    @property
    def duration_minutes(self) -> Optional[int]:
        if self.end_time and self.start_time:
            return int((self.end_time - self.start_time).total_seconds() / 60)
        return None

class Voucher(Base):
    __tablename__ = "vouchers"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    client_id = Column(String(36), ForeignKey("clients.id"), nullable=False)
    service_id = Column(String(36), ForeignKey("services.id"), nullable=False)
    total_sessions = Column(Integer, nullable=False)
    used_sessions = Column(Integer, default=0)
    total_price = Column(Numeric(10, 2), nullable=False)
    amount_paid = Column(Numeric(10, 2), default=0.0)
    payment_status = Column(String, default="pending") # pending, partial, paid
    purchase_date = Column(Date, nullable=False)
    expiration_date = Column(Date, nullable=False)

    client = relationship("Client", back_populates="vouchers")
    service = relationship("Service")

class ClinicSettings(Base):
    __tablename__ = "clinic_settings"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, unique=True, index=True)
    business_sector = Column(String, default="general", nullable=False)
    enable_consents = Column(Boolean, default=True, nullable=False)
    allow_online_booking = Column(Boolean, default=True, nullable=True)

    # Company Details
    clinic_name = Column(String, default="Estética Mercè")
    clinic_nif = Column(String, default="")
    clinic_address = Column(String, default="")
    clinic_phone = Column(String, default="")
    clinic_email = Column(String, default="")
    legal_name = Column(String, default="")
    clinic_description = Column(String, default="Tu centro de confianza para servicios personalizados y bienestar de primer nivel.")
    sanitary_register = Column(String, nullable=True)

    # Mobile Services & Geographical Coverage
    work_modality = Column(String, default="clinic_only") # "clinic_only", "home_only", "both"
    operations_center_address = Column(String, nullable=True)
    operations_center_latitude = Column(Float, nullable=True)
    operations_center_longitude = Column(Float, nullable=True)
    max_coverage_radius_km = Column(Float, default=10.0)
    whitelist_zones = Column(Text, nullable=True) # JSON list stored as string e.g. '["08001", "08002", "Badalona"]'

    # SMTP Configuration
    smtp_host = Column(String, nullable=True)
    smtp_port = Column(Integer, nullable=True)
    smtp_user = Column(String, nullable=True)
    smtp_password = Column(String, nullable=True)
    smtp_from_email = Column(String, nullable=True)
    smtp_use_tls = Column(Boolean, default=True)

    # Base64 Images
    logo_app_b64 = Column(Text, nullable=True)
    logo_pdf_b64 = Column(Text, nullable=True)
    signature_b64 = Column(Text, nullable=True)

    # Enlaces y Redes Sociales
    instagram_url = Column(String, nullable=True)
    # SEO e integraciones
    allow_search_engine_indexing = Column(Boolean, default=True)
    google_site_verification = Column(String(255), nullable=True)
    whatsapp_number = Column(String, nullable=True)
    maps_url = Column(String, nullable=True)
    gtm_container_id = Column(String(50), nullable=True)
    google_ads_id = Column(String(50), nullable=True)
    google_ads_conversion_label = Column(String(100), nullable=True)
    integrations_config = Column(JSONB, default=dict, nullable=True)

    # Horario Base (Agenda)
    open_time = Column(String, default="09:00")
    
    # UI Preferences
    booking_layout = Column(String, default="grid")
    close_time = Column(String, default="19:30")
    lunch_start = Column(String, nullable=True)
    lunch_end = Column(String, nullable=True)

    # Numeration
    invoice_prefix = Column(String, default="FA-{YY}-")
    invoice_next_number = Column(Integer, default=1)
    default_tax_rate = Column(Numeric(5, 2), default=21.0)
    booking_margin_hours = Column(Float, default=2.0)

    # Working Days (JSON array stored as string: e.g. "[1,2,3,4,5]")
    working_days = Column(String, nullable=True)  # 1=Lun...7=Dom

    # AI Configuration
    ai_provider = Column(String, default="gemini") # "gemini" or "openai"
    gemini_api_key = Column(String, nullable=True)
    openai_api_key = Column(String, nullable=True)
    gemini_model_text = Column(String, default="gemini-2.5-flash")
    gemini_model_image = Column(String, default="gemini-2.5-flash-image")
    openai_model_text = Column(String, default="gpt-4o-mini")
    openai_model_image = Column(String, default="dall-e-3")
    
    default_image_shot = Column(String, default="conceptual")
    default_image_style = Column(String, default="luxury")

    # Stripe Connect Configuration
    stripe_account_id = Column(String, nullable=True)
    stripe_charges_enabled = Column(Boolean, default=False)
    cancellation_margin_hours = Column(Integer, default=24)

    # Global Deposit Configuration
    global_deposit_required = Column(Boolean, default=False)
    global_deposit_amount = Column(Numeric(10, 2), nullable=True, default=0.0)

    # Design & Onboarding Tokens
    branding_font_headings = Column(String, default="Playfair")
    branding_font_body = Column(String, default="Inter")
    onboarding_completed = Column(Boolean, default=False)
    theme_palette = Column(String, default="charcoal-gold")
    accent_color = Column(String, default="#D4AF37")
    branding_palette_id = Column(String, default="dorado-antracita")
    blocked_days_cache = Column(JSONB, default=dict, nullable=True)
    accent_color_primary = Column(String, default="#D4AF37")
    accent_color_secondary = Column(String, default="#1C1917")
    dark_mode_enabled = Column(Boolean, default=False)
    border_radius = Column(String, default="suave")
    favicon_b64 = Column(Text, nullable=True)
    header_logo_height = Column(Integer, default=42, nullable=True)
    header_logo_padding_y = Column(Integer, default=0, nullable=True)
    header_logo_margin_right = Column(Integer, default=24, nullable=True)
    header_logo_margin_left = Column(Integer, default=0, nullable=True)
    header_logo_mode = Column(String, default="original", nullable=True)
    logo_mobile_b64 = Column(Text, nullable=True)
    mobile_logo_mode = Column(String, default="adaptive", nullable=True)
    mobile_logo_height = Column(Integer, default=36, nullable=True)
    logo_footer_b64 = Column(Text, nullable=True)
    footer_logo_mode = Column(String, default="white", nullable=True)
    # Modo Mostrador TPV & Terminales
    enable_counter_mode = Column(Boolean, default=False, nullable=True) # Activar Modo Mostrador TPV con PIN
    enable_time_clock = Column(Boolean, default=True, nullable=True) # Activar Fichaje Legal de Jornada
    counter_autolock_minutes = Column(Integer, default=10, nullable=True) # 0=desactivado, 5, 10, 15
    require_authorized_device = Column(Boolean, default=False, nullable=True) # Si es True, restringe acceso al panel a terminales homologados
    enable_stock_control = Column(Boolean, default=True, nullable=True) # Control global de inventario y alertas de reposición


class Invoice(Base):
    __tablename__ = "invoices"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    number = Column(String, nullable=True, index=True) # Fiscal/Folio number (e.g. FA-26-0001) scoped per tenant
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    client_id = Column(String(36), ForeignKey("clients.id"), nullable=False)
    amount = Column(Numeric(10, 2), nullable=False)
    concept = Column(String, nullable=False)
    date = Column(Date, nullable=False)
    status = Column(String, default="pending") # pending, paid
    tax_rate = Column(Numeric(5, 2), default=21.0)
    is_simplified = Column(Boolean, default=False)
    
    client = relationship("Client")

class TimeBlock(Base):
    __tablename__ = "time_blocks"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    staff_id = Column(String(36), ForeignKey("users.id"), nullable=True, index=True)
    start_time = Column(DateTime, nullable=False)
    end_time = Column(DateTime, nullable=False)
    reason = Column(String, nullable=True)
    is_annual_holiday = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    staff = relationship("User", foreign_keys=[staff_id])

class SiteContent(Base):
    __tablename__ = "site_content"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, unique=True, index=True)
    
    # Hero Section
    hero_title = Column(String, default="Descubre tu mejor versión")
    hero_subtitle = Column(String, default="Tratamientos estéticos avanzados y personalizados para resaltar tu belleza natural.")
    hero_show_button = Column(Boolean, default=True)
    hero_button_text = Column(String, default="Reservar Cita")
    hero_button_link = Column(String, default="/reservar")
    hero_image_url = Column(String, nullable=True)
    hero_video_url = Column(String, nullable=True)
    hero_alignment = Column(String, default="center") # top, center, bottom
    hero_horizontal_alignment = Column(String, default="center") # left, center, right
    hero_content_fullwidth = Column(Boolean, default=False)
    hero_title_size = Column(String, default="large") # medium, large, xl
    hero_subtitle_size = Column(String, default="medium") # small, medium, large
    hero_title_max_width = Column(Integer, default=100, nullable=True) # % de 30 a 100
    hero_price_enabled = Column(Boolean, default=False, nullable=True)
    hero_price_prefix = Column(String, default="Desde", nullable=True)
    hero_price_amount = Column(String, default="", nullable=True)
    hero_price_suffix = Column(String, default="€", nullable=True)
    hero_price_period = Column(String, default="", nullable=True) # MES, AÑO, SESIÓN, etc.
    hero_price_period_size = Column(Integer, default=100, nullable=True) # % escala de 50 a 160
    hero_price_period_offset_y = Column(Integer, default=0, nullable=True) # desplazamiento vertical en px (-15 a 15)
    hero_price_size = Column(String, default="large", nullable=True) # medium, large, xl
    hero_price_offset_y = Column(Integer, default=0, nullable=True) # desplazamiento vertical en px (-30 a 30)
    hero_price_style = Column(String, default="capsule_dark", nullable=True) # capsule_dark, outline, minimal, solid_white
    hero_button_style = Column(String, default="glass", nullable=True) # glass, gold_solid, outline, solid_white
    hero_responsive_config = Column(JSONB, default=dict, nullable=True) # {"tablet": {...}, "mobile": {...}}
    hero_slides = Column(JSONB, default=list, nullable=True) # Lista de slides configuradas
    hero_slider_autoplay = Column(Boolean, default=True, nullable=True)
    hero_slider_interval = Column(Integer, default=5, nullable=True) # Segundos entre diapositivas
    hero_slider_effect = Column(String, default="fade", nullable=True) # fade, slide
    hero_slider_show_arrows = Column(Boolean, default=True, nullable=True)
    hero_slider_show_dots = Column(Boolean, default=True, nullable=True)
    
    # About Section
    about_title = Column(String, default="Sobre Nosotros")
    about_text = Column(Text, default="Nuestra pasión es cuidar de ti y de tu piel con los tratamientos más innovadores.")
    about_image_url = Column(String, nullable=True)
    about_layout = Column(String, default="right") # left, right (imagen a la izq o der)
    about_show_button = Column(Boolean, default=False)
    about_button_text = Column(String, default="Saber Más")
    about_button_link = Column(String, default="/contacto")
    
    # CTA Section
    cta_title = Column(String, default="¿Lista para empezar a cuidarte?")
    cta_subtitle = Column(String, default="Pide cita hoy mismo o contáctanos para asesoramiento personalizado.")
    cta_button_text = Column(String, default="Contactar")
    cta_button_link = Column(String, default="/contacto")

    # Orden dinámico de la Home
    home_sections_order = Column(Text, nullable=True)
    # Diseño global de las secciones de categorías: 'cards_slider' | 'bento_grid'
    layout_style = Column(String(20), default="cards_slider", nullable=True)

    # Megamenú Configurable
    megamenu_layout = Column(String(20), default="bento", nullable=True)
    megamenu_categories_json = Column(JSONB, default=None, nullable=True)

    # Nuevos bloques modulares de portada
    featured_services_config = Column(JSONB, default=None, nullable=True)
    categories_catalog_config = Column(JSONB, default=None, nullable=True)

    # SEO Dinámico
    seo_title = Column(String, nullable=True)
    seo_description = Column(Text, nullable=True)
    seo_keywords = Column(String, nullable=True)
    translations = Column(JSONB, default=dict, nullable=True)

class Media(Base):
    __tablename__ = "media"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    filename = Column(String, nullable=False)
    url = Column(String, nullable=False)
    file_type = Column(String, nullable=False) # image, video
    mime_type = Column(String, nullable=True)
    size = Column(Integer, nullable=True)
    service_id = Column(String(36), ForeignKey("services.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    
    service = relationship("Service")

class Notification(Base):
    __tablename__ = "notifications"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False)
    title = Column(String, nullable=False)
    description = Column(String, nullable=False)
    type = Column(String, default="info") # success, error, warning, info
    read = Column(Boolean, default=False)
    extra_metadata = Column("metadata", JSONB, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", foreign_keys=[user_id])


class SiteNavigation(Base):
    __tablename__ = "site_navigation"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    label = Column(String(100), nullable=False)
    path = Column(String(255), nullable=False)
    is_visible = Column(Boolean, default=True)
    order_index = Column(Integer, default=0)
    is_custom = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class SiteBlock(Base):
    __tablename__ = "site_blocks"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    page_slug = Column(String(100), default="home")
    block_type = Column(String(50), nullable=False)
    content_data = Column(JSONB, nullable=False)
    order_index = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)


class LandingMarketingSettings(Base):
    __tablename__ = "landing_marketing_settings"
    id = Column(String(36), primary_key=True, default="global")
    hero_title = Column(String, default="El único software que tu clínica volverá a necesitar.")
    hero_subtitle = Column(String, default="Probookia unifica tu agenda, cobros, fichas médicas y marketing en una sola pantalla. Menos herramientas, cero fricción, más rentabilidad.")
    hero_tabs = Column(JSON, default=list, nullable=True)
    hero_image_1 = Column(Text, nullable=True)
    hero_image_2 = Column(Text, nullable=True)
    hero_image_3 = Column(Text, nullable=True)
    logo_svg = Column(Text, nullable=True)
    logo_footer_svg = Column(Text, nullable=True)
    primary_color = Column(String(7), default="#3b82f6")
    secondary_color = Column(String(7), default="#1c1917")
    tertiary_color = Column(String(7), default="#d4af37")
    font_family = Column(String(50), default="playfair_inter")
    font_family_body = Column(String(50), default="inter")
    font_weight_headings = Column(String(50), default="semibold")
    favicon_url = Column(Text, nullable=True)
    seo_title = Column(String, default="Probookia | El SaaS de Gestión para Centros de Estética y Salones Premium")
    seo_description = Column(String, default="La elegancia de tu negocio traducida en un SaaS de lujo. Agendas fluidas, expedientes médicos y cobros en una experiencia sublime.")
    seo_keywords = Column(String, default="saas, agenda online, centros de estetica, probookia")
    pain_comparison = Column(JSON, default=dict, nullable=True)
    pillars = Column(JSON, default=dict, nullable=True)


class LandingShowcaseSector(Base):
    __tablename__ = "landing_showcase_sectors"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    title = Column(String, nullable=False)
    slug = Column(String, nullable=False, unique=True)
    badge_text = Column(String, nullable=True)
    video_url = Column(String, nullable=True)
    image_url = Column(String, nullable=True)
    order_index = Column(Integer, default=0)


class DocSection(Base):
    __tablename__ = "doc_sections"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    slug = Column(String(255), nullable=False)
    title = Column(JSONB, default=dict, nullable=False)
    position = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint('slug', name='uq_doc_sections_slug'),
    )

    pages = relationship("DocPage", back_populates="section", cascade="all, delete-orphan", order_by="DocPage.position")


class DocPage(Base):
    __tablename__ = "doc_pages"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    section_id = Column(String(36), ForeignKey("doc_sections.id", ondelete="CASCADE"), nullable=False)
    slug = Column(String(255), nullable=False)
    title = Column(JSONB, default=dict, nullable=False)
    content = Column(JSONB, default=dict, nullable=False)
    position = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint('slug', name='uq_doc_pages_slug'),
    )

    section = relationship("DocSection", back_populates="pages")


class SubscriptionRequest(Base):
    __tablename__ = "subscription_requests"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False)
    plan_type = Column(String(20), nullable=False)
    billing_period = Column(String(20), nullable=False)
    amount = Column(Numeric(10, 2), nullable=False)
    reference_code = Column(String(10), nullable=False, unique=True, index=True)
    status = Column(String(20), nullable=False, default="pending")
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class TimeClockRecord(Base):
    __tablename__ = "time_clock_records"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id"), nullable=False, index=True)
    staff_id = Column(String(36), nullable=False, index=True)
    event_type = Column(String(20), nullable=False) # "clock_in", "break_start", "break_end", "clock_out"
    timestamp = Column(DateTime(timezone=True), default=datetime.utcnow, nullable=False)
    device_label = Column(String(100), default="Terminal Mostrador", nullable=True)
    device_id = Column(String(255), nullable=True)
    ip_address = Column(String(45), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class AuthorizedTerminal(Base):
    __tablename__ = "authorized_terminals"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    device_name = Column(String(100), nullable=False) # e.g. "PC Mostrador Principal - Chrome"
    token_hash = Column(String(128), nullable=False, index=True) # SHA-256 hash
    ip_address = Column(String(45), nullable=True)
    browser_info = Column(String(255), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_by_user_id = Column(String(36), nullable=True)
    last_seen_at = Column(DateTime(timezone=True), default=datetime.utcnow, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class SupportTicket(Base):
    __tablename__ = "support_tickets"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(36), nullable=True)
    user_email = Column(String(255), nullable=True)
    user_name = Column(String(255), nullable=True)
    ticket_type = Column(String(30), default="bug", nullable=False)  # 'bug' | 'feature_request' | 'question'
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=False)
    priority = Column(String(20), default="medium", nullable=False)  # 'low' | 'medium' | 'high' | 'urgent'
    status = Column(String(30), default="pending", nullable=False)  # 'pending' | 'in_progress' | 'planned' | 'resolved' | 'closed'
    screen_context = Column(String(255), nullable=True)
    chat_context = Column(Text, nullable=True)
    admin_notes = Column(Text, nullable=True)  # Notas internas exclusivas de Superadmin
    unread_for_tenant = Column(Boolean, default=False, nullable=False)
    unread_for_admin = Column(Boolean, default=True, nullable=False)
    last_tenant_email_at = Column(DateTime, nullable=True)
    last_admin_email_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)


class SupportTicketMessage(Base):
    __tablename__ = "support_ticket_messages"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    ticket_id = Column(String(36), ForeignKey("support_tickets.id", ondelete="CASCADE"), nullable=False, index=True)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    sender_type = Column(String(20), nullable=False)  # 'tenant' | 'super_admin'
    sender_user_id = Column(String(36), nullable=True)
    sender_name = Column(String(255), nullable=True)
    message = Column(Text, nullable=False)
    attachment_url = Column(String(500), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)






