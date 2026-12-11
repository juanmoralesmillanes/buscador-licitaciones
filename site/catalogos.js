// Catálogos de códigos usados por la Plataforma de Contratación del Sector Público
const ESTADOS = {
  PRE: "Anuncio previo",
  PUB: "En plazo",
  EV: "Pendiente de adjudicación",
  ADJ: "Adjudicada",
  RES: "Resuelta",
  ANUL: "Anulada",
};

const TIPOS = {
  "1": "Suministros",
  "2": "Servicios",
  "3": "Obras",
  "21": "Gestión de servicios públicos",
  "22": "Concesión de servicios",
  "31": "Concesión de obras públicas",
  "32": "Concesión de obras",
  "40": "Colaboración público-privada",
  "7": "Administrativo especial",
  "8": "Privado",
  "50": "Patrimonial",
  "999": "Otros",
};

const PROCEDIMIENTOS = {
  "1": "Abierto",
  "2": "Restringido",
  "3": "Negociado sin publicidad",
  "4": "Negociado con publicidad",
  "5": "Diálogo competitivo",
  "6": "Contrato menor",
  "7": "Derivado de acuerdo marco",
  "8": "Concurso de proyectos",
  "9": "Abierto simplificado",
  "10": "Asociación para la innovación",
  "11": "Derivado de asociación para la innovación",
  "12": "Basado en sistema dinámico de adquisición",
  "13": "Licitación con negociación",
  "100": "Normas internas",
  "999": "Otros",
};

// Provincias, NUTS y sectores están en catalogos.json (los comparte el script de Python)
let PROVINCIAS = {}, NUTS3 = {}, NUTS2_CCAA = {}, SECTORES = [];

// Divisiones CPV (2 primeros dígitos)
const CPV_DIVISIONES = {
  "03": "Agricultura, ganadería y pesca", "09": "Combustibles, electricidad y energía",
  "14": "Minería y minerales", "15": "Alimentos y bebidas",
  "16": "Maquinaria agrícola", "18": "Ropa, calzado y accesorios",
  "19": "Cuero, textiles, plásticos y caucho", "22": "Impresos y publicaciones",
  "24": "Productos químicos", "30": "Equipos de oficina e informática",
  "31": "Maquinaria y material eléctrico", "32": "Radio, TV y telecomunicaciones",
  "33": "Equipamiento médico y farmacéutico", "34": "Vehículos y equipos de transporte",
  "35": "Seguridad, bomberos, policía y defensa", "37": "Deporte, juegos e instrumentos musicales",
  "38": "Equipos de laboratorio y precisión", "39": "Mobiliario y equipamiento",
  "41": "Agua", "42": "Maquinaria industrial", "43": "Maquinaria de minería y construcción",
  "44": "Materiales de construcción", "45": "Obras de construcción",
  "48": "Software y sistemas de información", "50": "Reparación y mantenimiento",
  "51": "Instalación", "55": "Hostelería y restauración", "60": "Transporte",
  "63": "Servicios auxiliares de transporte y viajes", "64": "Correos y telecomunicaciones",
  "65": "Suministro de agua, gas y electricidad", "66": "Financieros y seguros",
  "70": "Inmobiliarios", "71": "Arquitectura, ingeniería e inspección",
  "72": "Servicios informáticos (TI)", "73": "Investigación y desarrollo (I+D)",
  "75": "Administración pública y defensa", "76": "Servicios a la industria del petróleo y gas",
  "77": "Agricultura, silvicultura y jardinería", "79": "Servicios a empresas (jurídicos, consultoría, marketing…)",
  "80": "Educación y formación", "85": "Servicios sanitarios y sociales",
  "90": "Residuos, limpieza y medio ambiente", "92": "Servicios culturales, deportivos y recreativos",
  "98": "Otros servicios comunitarios y personales",
};
