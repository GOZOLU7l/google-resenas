// Todas las medidas de los diseños están en milímetros (mm) reales.

export type ElementType = 'text' | 'image' | 'qr' | 'nfc' | 'stars' | 'google' | 'icon' | 'shape';

export interface BaseElement {
  id: string;
  type: ElementType;
  name?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  opacity: number;
  locked?: boolean;
  hidden?: boolean;
}

export interface TextElement extends BaseElement {
  type: 'text';
  text: string;
  /** Si es 'businessName' el texto se toma del nombre del negocio del diseño. */
  bind?: 'businessName';
  fontFamily: string;
  fontSize: number; // mm
  fontWeight: number;
  italic?: boolean;
  color: string;
  align: 'start' | 'middle' | 'end';
  lineHeight: number; // multiplicador
  letterSpacing: number; // mm
  uppercase?: boolean;
}

export interface ImageElement extends BaseElement {
  type: 'image';
  /** 'logo' usa el logotipo del negocio; de lo contrario se usa src. */
  bind?: 'logo';
  src?: string;
  radius: number; // mm
  fit: 'contain' | 'cover';
}

export type QRModuleStyle = 'square' | 'rounded' | 'dots';
export type QRErrorLevel = 'L' | 'M' | 'Q' | 'H';

export interface QRElement extends BaseElement {
  type: 'qr';
  fg: string;
  bg: string;
  ecl: QRErrorLevel;
  moduleStyle: QRModuleStyle;
  quietZone: number; // módulos (recomendado 4)
  radius: number; // radio del panel en mm
  logoInCenter?: boolean;
}

export interface NfcElement extends BaseElement {
  type: 'nfc';
  variant: 'waves' | 'badge' | 'phone';
  color: string;
  bg: string;
}

export interface StarsElement extends BaseElement {
  type: 'stars';
  color: string;
  count: number;
}

export interface GoogleElement extends BaseElement {
  type: 'google';
  variant: 'color' | 'mono';
  color: string; // para variante mono y la etiqueta
  label: string;
  fontFamily: string;
}

export interface IconElement extends BaseElement {
  type: 'icon';
  icon: string;
  color: string;
  strokeWidth: number;
}

export interface ShapeElement extends BaseElement {
  type: 'shape';
  shape: 'rect' | 'ellipse' | 'line';
  fill: string;
  stroke: string;
  strokeWidth: number; // mm
  radius: number; // mm
}

export type DesignElement =
  | TextElement
  | ImageElement
  | QRElement
  | NfcElement
  | StarsElement
  | GoogleElement
  | IconElement
  | ShapeElement;

export type BgPattern = 'none' | 'dots' | 'grid' | 'diagonal' | 'waves' | 'confetti';

export interface Background {
  type: 'solid' | 'gradient' | 'image';
  color: string;
  color2: string;
  angle: number;
  image?: string;
  imageOpacity: number;
  pattern: BgPattern;
  patternColor: string;
  patternOpacity: number;
}

export type ProductModel = 'acrylic' | 'stand' | 'card' | 'wall' | 'wood';

/** Configuración del producto físico (Vista previa 3D). Se guarda dentro del propio diseño. */
export interface ProductConfig {
  model: ProductModel;
  /** Espesor en mm (en «soporte» es el de cada lámina; en «pared», la profundidad del marco). */
  thickness: number;
  /** Radio de las esquinas en mm. */
  radius: number;
  /** Material principal (tinte del acrílico, color del marco, tipo de madera…). Depende del modelo. */
  material: string;
  finish: 'glossy' | 'matte';
  /** Separadores metálicos (acrílico). */
  standoffs: boolean;
  hardware: 'silver' | 'gold' | 'black';
  /** Parámetro específico: posición de separadores (acrílico), inclinación en ° (soporte), ancho de marco (pared), bisel (madera). */
  extra: number;
  /** Cara trasera: información generada, el mismo arte o en blanco. */
  backFace: 'info' | 'same' | 'blank';
  /** Madera: impresión a color o grabado. */
  printMode: 'print' | 'engrave';
  scene: 'studio' | 'counter' | 'wall';
}

export interface Design {
  id: string;
  name: string;
  formatId: string;
  width: number; // mm
  height: number; // mm
  templateId: string;
  businessName: string;
  businessType: BusinessType;
  logo?: string;
  link: string;
  background: Background;
  elements: DesignElement[];
  /** Producto 3D elegido en la Vista previa 3D (opcional: los diseños creados en el editor 2D no lo tienen). */
  product?: ProductConfig;
  createdAt: number;
  updatedAt: number;
}

export type BusinessType =
  | 'restaurant'
  | 'cafe'
  | 'hotel'
  | 'hardware'
  | 'retail'
  | 'beauty'
  | 'clinic'
  | 'workshop'
  | 'services'
  | 'other';

export interface BusinessProfile {
  name: string;
  type: BusinessType;
  /** URL de seguimiento que codifican el QR y el NFC (redirige al enlace oficial de Google). */
  link: string;
  logo?: string;
  primary: string;
  secondary: string;
}

export type CompanyStatus = 'active' | 'suspended';

export interface Company {
  id: string;
  business_name: string;
  legal_name: string | null;
  tax_id: string | null;
  industry: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  logo_url: string | null;
  maps_url: string | null;
  review_url: string | null;
  google_location_id: string | null;
  primary_color: string;
  secondary_color: string;
  status: CompanyStatus;
  created_at: string;
  updated_at: string;
}

export interface CompanyLocation {
  id: string;
  company_id: string;
  location_name: string;
  google_location_id: string | null;
  maps_url: string | null;
  review_url: string | null;
  created_at: string;
}

export interface ReviewLink {
  id: string;
  company_id: string;
  location_id: string | null;
  slug: string;
  destination_url: string;
  is_active: boolean;
  created_at: string;
}

export interface NfcTag {
  id: string;
  company_id: string;
  review_link_id: string;
  qr_code_id: string | null;
  tag_identifier: string | null;
  status: 'pending' | 'programmed' | 'disabled';
  created_at: string;
}

export interface Feedback {
  id: string;
  company_id: string;
  review_link_id: string | null;
  rating: number;
  comment: string;
  customer_name: string | null;
  source: 'form' | 'manual' | 'import';
  consent_status: 'granted' | 'revoked';
  created_at: string;
}

export interface GoogleConnection {
  company_id: string;
  google_account_reference: string | null;
  connection_status: 'pending' | 'connected' | 'revoked' | 'error';
  last_sync_at: string | null;
  last_error: string | null;
}

export interface GoogleReview {
  id: string;
  location_id: string;
  google_review_id: string;
  rating: number;
  comment: string | null;
  reviewer_name: string | null;
  reply_comment: string | null;
  reply_at: string | null;
  published_at: string | null;
  fetched_at: string;
  expires_at: string;
}

export type Role = 'ADMINISTRADOR_GENERAL' | 'EMPRESA';

export interface PrintFormat {
  id: string;
  name: string;
  description: string;
  width: number;
  height: number;
}

export type View =
  | 'dashboard'
  | 'templates'
  | 'editor'
  | 'qr'
  | 'nfc'
  | 'preview'
  | 'export'
  | 'history';
