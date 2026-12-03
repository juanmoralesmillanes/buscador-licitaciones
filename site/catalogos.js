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

// Provincias por prefijo de código postal
const PROVINCIAS = {
  "01": ["Araba/Álava", "País Vasco"], "02": ["Albacete", "Castilla-La Mancha"],
  "03": ["Alicante", "Comunitat Valenciana"], "04": ["Almería", "Andalucía"],
  "05": ["Ávila", "Castilla y León"], "06": ["Badajoz", "Extremadura"],
  "07": ["Illes Balears", "Illes Balears"], "08": ["Barcelona", "Cataluña"],
  "09": ["Burgos", "Castilla y León"], "10": ["Cáceres", "Extremadura"],
  "11": ["Cádiz", "Andalucía"], "12": ["Castellón", "Comunitat Valenciana"],
  "13": ["Ciudad Real", "Castilla-La Mancha"], "14": ["Córdoba", "Andalucía"],
  "15": ["A Coruña", "Galicia"], "16": ["Cuenca", "Castilla-La Mancha"],
  "17": ["Girona", "Cataluña"], "18": ["Granada", "Andalucía"],
  "19": ["Guadalajara", "Castilla-La Mancha"], "20": ["Gipuzkoa", "País Vasco"],
  "21": ["Huelva", "Andalucía"], "22": ["Huesca", "Aragón"],
  "23": ["Jaén", "Andalucía"], "24": ["León", "Castilla y León"],
  "25": ["Lleida", "Cataluña"], "26": ["La Rioja", "La Rioja"],
  "27": ["Lugo", "Galicia"], "28": ["Madrid", "Comunidad de Madrid"],
  "29": ["Málaga", "Andalucía"], "30": ["Murcia", "Región de Murcia"],
  "31": ["Navarra", "Navarra"], "32": ["Ourense", "Galicia"],
  "33": ["Asturias", "Asturias"], "34": ["Palencia", "Castilla y León"],
  "35": ["Las Palmas", "Canarias"], "36": ["Pontevedra", "Galicia"],
  "37": ["Salamanca", "Castilla y León"], "38": ["Santa Cruz de Tenerife", "Canarias"],
  "39": ["Cantabria", "Cantabria"], "40": ["Segovia", "Castilla y León"],
  "41": ["Sevilla", "Andalucía"], "42": ["Soria", "Castilla y León"],
  "43": ["Tarragona", "Cataluña"], "44": ["Teruel", "Aragón"],
  "45": ["Toledo", "Castilla-La Mancha"], "46": ["Valencia", "Comunitat Valenciana"],
  "47": ["Valladolid", "Castilla y León"], "48": ["Bizkaia", "País Vasco"],
  "49": ["Zamora", "Castilla y León"], "50": ["Zaragoza", "Aragón"],
  "51": ["Ceuta", "Ceuta"], "52": ["Melilla", "Melilla"],
};

// NUTS3 (2021) -> prefijo de provincia
const NUTS3 = {
  ES111: "15", ES112: "27", ES113: "32", ES114: "36", ES120: "33", ES130: "39",
  ES211: "01", ES212: "20", ES213: "48", ES220: "31", ES230: "26",
  ES241: "22", ES242: "44", ES243: "50", ES300: "28",
  ES411: "05", ES412: "09", ES413: "24", ES414: "34", ES415: "37", ES416: "40",
  ES417: "42", ES418: "47", ES419: "49",
  ES421: "02", ES422: "13", ES423: "16", ES424: "19", ES425: "45",
  ES431: "06", ES432: "10",
  ES511: "08", ES512: "17", ES513: "25", ES514: "43",
  ES521: "03", ES522: "12", ES523: "46",
  ES531: "07", ES532: "07", ES533: "07",
  ES611: "04", ES612: "11", ES613: "14", ES614: "18", ES615: "21", ES616: "23",
  ES617: "29", ES618: "41", ES620: "30", ES630: "51", ES640: "52",
  ES703: "38", ES704: "35", ES705: "35", ES706: "38", ES707: "38", ES708: "35", ES709: "38",
};

const NUTS2_CCAA = {
  ES11: "Galicia", ES12: "Asturias", ES13: "Cantabria", ES21: "País Vasco",
  ES22: "Navarra", ES23: "La Rioja", ES24: "Aragón", ES30: "Comunidad de Madrid",
  ES41: "Castilla y León", ES42: "Castilla-La Mancha", ES43: "Extremadura",
  ES51: "Cataluña", ES52: "Comunitat Valenciana", ES53: "Illes Balears",
  ES61: "Andalucía", ES62: "Región de Murcia", ES63: "Ceuta", ES64: "Melilla",
  ES70: "Canarias",
};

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
