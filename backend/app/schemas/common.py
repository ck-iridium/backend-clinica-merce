from pydantic import BaseModel, Field
from typing import Optional, List

# --- Onboarding Wizard ---
class ExtraLocationPayload(BaseModel):
    name: str
    address: str
    phone: Optional[str] = None

class InitialResourcePayload(BaseModel):
    name: str
    quantity: int = 1
    location_index: int = 0

class InitialTeamMemberPayload(BaseModel):
    full_name: str
    email: Optional[str] = None
    role: str = "specialist"

class OnboardingSetupRequest(BaseModel):
    clinic_name: str
    logo_app_b64: Optional[str] = None
    industry: str = Field(..., description="Estética y Bienestar, Medicina Estética, Clínicas de Salud, Salones y Barberías")
    open_time: str = "09:00"
    close_time: str = "19:00"
    lunch_start: Optional[str] = None
    lunch_end: Optional[str] = None
    working_days: List[int] = [1, 2, 3, 4, 5]
    load_demo_data: bool = True
    allow_online_booking: Optional[bool] = True
    work_modality: Optional[str] = "clinic_only"  # "clinic_only", "home_only", "both"
    location_name: Optional[str] = None
    location_address: Optional[str] = None
    location_phone: Optional[str] = None
    operations_center_address: Optional[str] = None
    max_coverage_radius_km: Optional[float] = 10.0
    extra_locations: Optional[List[ExtraLocationPayload]] = None
    initial_resources: Optional[List[InitialResourcePayload]] = None
    initial_team_members: Optional[List[InitialTeamMemberPayload]] = None
    theme_palette: Optional[str] = None
    accent_color_primary: Optional[str] = None
    accent_color_secondary: Optional[str] = None
    branding_font_headings: Optional[str] = None
    branding_font_body: Optional[str] = None

# --- BULK ACTIONS ---
class BulkActionPayload(BaseModel):
    ids: List[str]

class BulkStatusPayload(BaseModel):
    ids: List[str]
    is_active: bool

class BulkWebVisibilityPayload(BaseModel):
    ids: List[str]
    is_visible_on_web: Optional[bool] = None
    is_visible_on_pos: Optional[bool] = None

class BulkTrackStockPayload(BaseModel):
    ids: List[str]
    track_stock: bool
