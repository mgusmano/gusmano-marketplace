// Sencha sign-in, trial sign-up and trial sign-in for the AI Hub Worker (ai-hub).
// Merge these routes into the Worker's Hono app: call registerSenchaLoginRoutes(app) once, next to the /api/log routes.
// All the logic lives here; the plugin (sencha-hub/hooks/helpers/senchaLogin.ts) only sends the form and shows the reply.
// Needs the D1 binding DB (the same one as /api/log). Trials are kept in the table `trials`, created on first use.
// The password is read from the request body and sent to api.sencha.com only. It is never stored or logged.
// Data copied from the VS Code extension's sign-up page (the agent project's src/LoginManagerHelper.ts).

const SENCHA_LOGIN_URL = 'https://api.sencha.com/login'
const SENCHA_MYGET_URL = 'https://api.sencha.com/v1/myget'
const EMAIL_CHECK_URL = 'https://www.sencha.com/wp-admin/admin-ajax.php?action=check_valid_email&email='
const ELOQUA_URL = 'https://s608.t.eloqua.com/e/f2'
const ELOQUA_FORM = 'SNC-ProductTrial-EXTJSRAPIDTrial-230711'
const TRIAL_DAYS = 30

// the license_type the server reports for each account type on the sign-in form
const LICENSE_TYPE_FOR: Record<string, string> = { pro: 'PRO', enterprise: 'ENT' }

// ---------------------------------------------------------------------------
// Registration data (countries, states, GDPR countries, state labels)
// ---------------------------------------------------------------------------
const TRIAL_COUNTRIES: { code: string; name: string }[] = [
 {
  "code": "AF",
  "name": "Afghanistan"
 },
 {
  "code": "AX",
  "name": "Aland Islands"
 },
 {
  "code": "AL",
  "name": "Albania"
 },
 {
  "code": "DZ",
  "name": "Algeria"
 },
 {
  "code": "AS",
  "name": "American Samoa"
 },
 {
  "code": "AD",
  "name": "Andorra"
 },
 {
  "code": "AO",
  "name": "Angola"
 },
 {
  "code": "AI",
  "name": "Anguilla"
 },
 {
  "code": "AQ",
  "name": "Antarctica"
 },
 {
  "code": "AG",
  "name": "Antigua and Barbuda"
 },
 {
  "code": "AR",
  "name": "Argentina"
 },
 {
  "code": "AM",
  "name": "Armenia"
 },
 {
  "code": "AW",
  "name": "Aruba"
 },
 {
  "code": "AU",
  "name": "Australia"
 },
 {
  "code": "AT",
  "name": "Austria"
 },
 {
  "code": "AZ",
  "name": "Azerbaijan"
 },
 {
  "code": "BS",
  "name": "Bahamas"
 },
 {
  "code": "BH",
  "name": "Bahrain"
 },
 {
  "code": "BD",
  "name": "Bangladesh"
 },
 {
  "code": "BB",
  "name": "Barbados"
 },
 {
  "code": "BY",
  "name": "Belarus"
 },
 {
  "code": "BE",
  "name": "Belgium"
 },
 {
  "code": "BZ",
  "name": "Belize"
 },
 {
  "code": "BJ",
  "name": "Benin"
 },
 {
  "code": "BM",
  "name": "Bermuda"
 },
 {
  "code": "BT",
  "name": "Bhutan"
 },
 {
  "code": "BO",
  "name": "Bolivia"
 },
 {
  "code": "BQ",
  "name": "Bonaire, Sint Eustatius and Saba"
 },
 {
  "code": "BA",
  "name": "Bosnia and Herzegovina"
 },
 {
  "code": "BW",
  "name": "Botswana"
 },
 {
  "code": "BV",
  "name": "Bouvet Island"
 },
 {
  "code": "BR",
  "name": "Brazil"
 },
 {
  "code": "IO",
  "name": "British Indian Ocean Territory"
 },
 {
  "code": "BN",
  "name": "Brunei Darussalam"
 },
 {
  "code": "BG",
  "name": "Bulgaria"
 },
 {
  "code": "BF",
  "name": "Burkina Faso"
 },
 {
  "code": "BI",
  "name": "Burundi"
 },
 {
  "code": "KH",
  "name": "Cambodia"
 },
 {
  "code": "CM",
  "name": "Cameroon"
 },
 {
  "code": "CA",
  "name": "Canada"
 },
 {
  "code": "CV",
  "name": "Cape Verde"
 },
 {
  "code": "KY",
  "name": "Cayman Islands"
 },
 {
  "code": "CF",
  "name": "Central African Republic"
 },
 {
  "code": "TD",
  "name": "Chad"
 },
 {
  "code": "CL",
  "name": "Chile"
 },
 {
  "code": "CN",
  "name": "China"
 },
 {
  "code": "CX",
  "name": "Christmas Island"
 },
 {
  "code": "CC",
  "name": "Cocos (Keeling) Islands"
 },
 {
  "code": "CO",
  "name": "Colombia"
 },
 {
  "code": "KM",
  "name": "Comoros"
 },
 {
  "code": "CG",
  "name": "Congo"
 },
 {
  "code": "CD",
  "name": "Congo, Democratic Republic of the Congo"
 },
 {
  "code": "CK",
  "name": "Cook Islands"
 },
 {
  "code": "CR",
  "name": "Costa Rica"
 },
 {
  "code": "CI",
  "name": "Cote D'Ivoire"
 },
 {
  "code": "HR",
  "name": "Croatia"
 },
 {
  "code": "CU",
  "name": "Cuba"
 },
 {
  "code": "CW",
  "name": "Curacao"
 },
 {
  "code": "CY",
  "name": "Cyprus"
 },
 {
  "code": "CZ",
  "name": "Czech Republic"
 },
 {
  "code": "DK",
  "name": "Denmark"
 },
 {
  "code": "DJ",
  "name": "Djibouti"
 },
 {
  "code": "DM",
  "name": "Dominica"
 },
 {
  "code": "DO",
  "name": "Dominican Republic"
 },
 {
  "code": "EC",
  "name": "Ecuador"
 },
 {
  "code": "EG",
  "name": "Egypt"
 },
 {
  "code": "SV",
  "name": "El Salvador"
 },
 {
  "code": "GQ",
  "name": "Equatorial Guinea"
 },
 {
  "code": "ER",
  "name": "Eritrea"
 },
 {
  "code": "EE",
  "name": "Estonia"
 },
 {
  "code": "ET",
  "name": "Ethiopia"
 },
 {
  "code": "FK",
  "name": "Falkland Islands (Malvinas)"
 },
 {
  "code": "FO",
  "name": "Faroe Islands"
 },
 {
  "code": "FJ",
  "name": "Fiji"
 },
 {
  "code": "FI",
  "name": "Finland"
 },
 {
  "code": "FR",
  "name": "France"
 },
 {
  "code": "GF",
  "name": "French Guiana"
 },
 {
  "code": "PF",
  "name": "French Polynesia"
 },
 {
  "code": "TF",
  "name": "French Southern Territories"
 },
 {
  "code": "GA",
  "name": "Gabon"
 },
 {
  "code": "GM",
  "name": "Gambia"
 },
 {
  "code": "GE",
  "name": "Georgia"
 },
 {
  "code": "DE",
  "name": "Germany"
 },
 {
  "code": "GH",
  "name": "Ghana"
 },
 {
  "code": "GI",
  "name": "Gibraltar"
 },
 {
  "code": "GR",
  "name": "Greece"
 },
 {
  "code": "GL",
  "name": "Greenland"
 },
 {
  "code": "GD",
  "name": "Grenada"
 },
 {
  "code": "GP",
  "name": "Guadeloupe"
 },
 {
  "code": "GU",
  "name": "Guam"
 },
 {
  "code": "GT",
  "name": "Guatemala"
 },
 {
  "code": "GG",
  "name": "Guernsey"
 },
 {
  "code": "GN",
  "name": "Guinea"
 },
 {
  "code": "GW",
  "name": "Guinea-Bissau"
 },
 {
  "code": "GY",
  "name": "Guyana"
 },
 {
  "code": "HT",
  "name": "Haiti"
 },
 {
  "code": "HM",
  "name": "Heard Island and Mcdonald Islands"
 },
 {
  "code": "VA",
  "name": "Holy See (Vatican City State)"
 },
 {
  "code": "HN",
  "name": "Honduras"
 },
 {
  "code": "HK",
  "name": "Hong Kong"
 },
 {
  "code": "HU",
  "name": "Hungary"
 },
 {
  "code": "IS",
  "name": "Iceland"
 },
 {
  "code": "IN",
  "name": "India"
 },
 {
  "code": "ID",
  "name": "Indonesia"
 },
 {
  "code": "IR",
  "name": "Iran, Islamic Republic of"
 },
 {
  "code": "IQ",
  "name": "Iraq"
 },
 {
  "code": "IE",
  "name": "Ireland"
 },
 {
  "code": "IM",
  "name": "Isle of Man"
 },
 {
  "code": "IL",
  "name": "Israel"
 },
 {
  "code": "IT",
  "name": "Italy"
 },
 {
  "code": "JM",
  "name": "Jamaica"
 },
 {
  "code": "JP",
  "name": "Japan"
 },
 {
  "code": "JE",
  "name": "Jersey"
 },
 {
  "code": "JO",
  "name": "Jordan"
 },
 {
  "code": "KZ",
  "name": "Kazakhstan"
 },
 {
  "code": "KE",
  "name": "Kenya"
 },
 {
  "code": "KI",
  "name": "Kiribati"
 },
 {
  "code": "KP",
  "name": "Korea, Democratic People's Republic of"
 },
 {
  "code": "KR",
  "name": "Korea, Republic of"
 },
 {
  "code": "XK",
  "name": "Kosovo"
 },
 {
  "code": "KW",
  "name": "Kuwait"
 },
 {
  "code": "KG",
  "name": "Kyrgyzstan"
 },
 {
  "code": "LA",
  "name": "Lao People's Democratic Republic"
 },
 {
  "code": "LV",
  "name": "Latvia"
 },
 {
  "code": "LB",
  "name": "Lebanon"
 },
 {
  "code": "LS",
  "name": "Lesotho"
 },
 {
  "code": "LR",
  "name": "Liberia"
 },
 {
  "code": "LY",
  "name": "Libyan Arab Jamahiriya"
 },
 {
  "code": "LI",
  "name": "Liechtenstein"
 },
 {
  "code": "LT",
  "name": "Lithuania"
 },
 {
  "code": "LU",
  "name": "Luxembourg"
 },
 {
  "code": "MO",
  "name": "Macao"
 },
 {
  "code": "MK",
  "name": "Macedonia, the Former Yugoslav Republic of"
 },
 {
  "code": "MG",
  "name": "Madagascar"
 },
 {
  "code": "MW",
  "name": "Malawi"
 },
 {
  "code": "MY",
  "name": "Malaysia"
 },
 {
  "code": "MV",
  "name": "Maldives"
 },
 {
  "code": "ML",
  "name": "Mali"
 },
 {
  "code": "MT",
  "name": "Malta"
 },
 {
  "code": "MH",
  "name": "Marshall Islands"
 },
 {
  "code": "MQ",
  "name": "Martinique"
 },
 {
  "code": "MR",
  "name": "Mauritania"
 },
 {
  "code": "MU",
  "name": "Mauritius"
 },
 {
  "code": "YT",
  "name": "Mayotte"
 },
 {
  "code": "MX",
  "name": "Mexico"
 },
 {
  "code": "FM",
  "name": "Micronesia, Federated States of"
 },
 {
  "code": "MD",
  "name": "Moldova, Republic of"
 },
 {
  "code": "MC",
  "name": "Monaco"
 },
 {
  "code": "MN",
  "name": "Mongolia"
 },
 {
  "code": "ME",
  "name": "Montenegro"
 },
 {
  "code": "MS",
  "name": "Montserrat"
 },
 {
  "code": "MA",
  "name": "Morocco"
 },
 {
  "code": "MZ",
  "name": "Mozambique"
 },
 {
  "code": "MM",
  "name": "Myanmar"
 },
 {
  "code": "NA",
  "name": "Namibia"
 },
 {
  "code": "NR",
  "name": "Nauru"
 },
 {
  "code": "NP",
  "name": "Nepal"
 },
 {
  "code": "NL",
  "name": "Netherlands"
 },
 {
  "code": "AN",
  "name": "Netherlands Antilles"
 },
 {
  "code": "NC",
  "name": "New Caledonia"
 },
 {
  "code": "NZ",
  "name": "New Zealand"
 },
 {
  "code": "NI",
  "name": "Nicaragua"
 },
 {
  "code": "NE",
  "name": "Niger"
 },
 {
  "code": "NG",
  "name": "Nigeria"
 },
 {
  "code": "NU",
  "name": "Niue"
 },
 {
  "code": "NF",
  "name": "Norfolk Island"
 },
 {
  "code": "MP",
  "name": "Northern Mariana Islands"
 },
 {
  "code": "NO",
  "name": "Norway"
 },
 {
  "code": "OM",
  "name": "Oman"
 },
 {
  "code": "PK",
  "name": "Pakistan"
 },
 {
  "code": "PW",
  "name": "Palau"
 },
 {
  "code": "PS",
  "name": "Palestinian Territory, Occupied"
 },
 {
  "code": "PA",
  "name": "Panama"
 },
 {
  "code": "PG",
  "name": "Papua New Guinea"
 },
 {
  "code": "PY",
  "name": "Paraguay"
 },
 {
  "code": "PE",
  "name": "Peru"
 },
 {
  "code": "PH",
  "name": "Philippines"
 },
 {
  "code": "PN",
  "name": "Pitcairn"
 },
 {
  "code": "PL",
  "name": "Poland"
 },
 {
  "code": "PT",
  "name": "Portugal"
 },
 {
  "code": "PR",
  "name": "Puerto Rico"
 },
 {
  "code": "QA",
  "name": "Qatar"
 },
 {
  "code": "RE",
  "name": "Reunion"
 },
 {
  "code": "RO",
  "name": "Romania"
 },
 {
  "code": "RU",
  "name": "Russian Federation"
 },
 {
  "code": "RW",
  "name": "Rwanda"
 },
 {
  "code": "BL",
  "name": "Saint Barthelemy"
 },
 {
  "code": "SH",
  "name": "Saint Helena"
 },
 {
  "code": "KN",
  "name": "Saint Kitts and Nevis"
 },
 {
  "code": "LC",
  "name": "Saint Lucia"
 },
 {
  "code": "MF",
  "name": "Saint Martin"
 },
 {
  "code": "PM",
  "name": "Saint Pierre and Miquelon"
 },
 {
  "code": "VC",
  "name": "Saint Vincent and the Grenadines"
 },
 {
  "code": "WS",
  "name": "Samoa"
 },
 {
  "code": "SM",
  "name": "San Marino"
 },
 {
  "code": "ST",
  "name": "Sao Tome and Principe"
 },
 {
  "code": "SA",
  "name": "Saudi Arabia"
 },
 {
  "code": "SN",
  "name": "Senegal"
 },
 {
  "code": "RS",
  "name": "Serbia"
 },
 {
  "code": "CS",
  "name": "Serbia and Montenegro"
 },
 {
  "code": "SC",
  "name": "Seychelles"
 },
 {
  "code": "SL",
  "name": "Sierra Leone"
 },
 {
  "code": "SG",
  "name": "Singapore"
 },
 {
  "code": "SX",
  "name": "Sint Maarten"
 },
 {
  "code": "SK",
  "name": "Slovakia"
 },
 {
  "code": "SI",
  "name": "Slovenia"
 },
 {
  "code": "SB",
  "name": "Solomon Islands"
 },
 {
  "code": "SO",
  "name": "Somalia"
 },
 {
  "code": "ZA",
  "name": "South Africa"
 },
 {
  "code": "GS",
  "name": "South Georgia and the South Sandwich Islands"
 },
 {
  "code": "SS",
  "name": "South Sudan"
 },
 {
  "code": "ES",
  "name": "Spain"
 },
 {
  "code": "LK",
  "name": "Sri Lanka"
 },
 {
  "code": "SD",
  "name": "Sudan"
 },
 {
  "code": "SR",
  "name": "Suriname"
 },
 {
  "code": "SJ",
  "name": "Svalbard and Jan Mayen"
 },
 {
  "code": "SZ",
  "name": "Swaziland"
 },
 {
  "code": "SE",
  "name": "Sweden"
 },
 {
  "code": "CH",
  "name": "Switzerland"
 },
 {
  "code": "SY",
  "name": "Syrian Arab Republic"
 },
 {
  "code": "TW",
  "name": "Taiwan, Province of China"
 },
 {
  "code": "TJ",
  "name": "Tajikistan"
 },
 {
  "code": "TZ",
  "name": "Tanzania, United Republic of"
 },
 {
  "code": "TH",
  "name": "Thailand"
 },
 {
  "code": "TL",
  "name": "Timor-Leste"
 },
 {
  "code": "TG",
  "name": "Togo"
 },
 {
  "code": "TK",
  "name": "Tokelau"
 },
 {
  "code": "TO",
  "name": "Tonga"
 },
 {
  "code": "TT",
  "name": "Trinidad and Tobago"
 },
 {
  "code": "TN",
  "name": "Tunisia"
 },
 {
  "code": "TR",
  "name": "Turkey"
 },
 {
  "code": "TM",
  "name": "Turkmenistan"
 },
 {
  "code": "TC",
  "name": "Turks and Caicos Islands"
 },
 {
  "code": "TV",
  "name": "Tuvalu"
 },
 {
  "code": "UG",
  "name": "Uganda"
 },
 {
  "code": "UA",
  "name": "Ukraine"
 },
 {
  "code": "AE",
  "name": "United Arab Emirates"
 },
 {
  "code": "GB",
  "name": "United Kingdom"
 },
 {
  "code": "US",
  "name": "United States"
 },
 {
  "code": "UM",
  "name": "United States Minor Outlying Islands"
 },
 {
  "code": "UY",
  "name": "Uruguay"
 },
 {
  "code": "UZ",
  "name": "Uzbekistan"
 },
 {
  "code": "VU",
  "name": "Vanuatu"
 },
 {
  "code": "VE",
  "name": "Venezuela"
 },
 {
  "code": "VN",
  "name": "Vietnam"
 },
 {
  "code": "VG",
  "name": "Virgin Islands, British"
 },
 {
  "code": "VI",
  "name": "Virgin Islands, U.s."
 },
 {
  "code": "WF",
  "name": "Wallis and Futuna"
 },
 {
  "code": "EH",
  "name": "Western Sahara"
 },
 {
  "code": "YE",
  "name": "Yemen"
 },
 {
  "code": "ZM",
  "name": "Zambia"
 },
 {
  "code": "ZW",
  "name": "Zimbabwe"
 }
];

const TRIAL_STATES: Record<string, { code: string; name: string }[]> = {
 "BR": [
  {
   "code": "AC",
   "name": "Acre"
  },
  {
   "code": "AL",
   "name": "Alagoas"
  },
  {
   "code": "AP",
   "name": "Amapá"
  },
  {
   "code": "AM",
   "name": "Amazonas"
  },
  {
   "code": "BA",
   "name": "Bahia"
  },
  {
   "code": "CE",
   "name": "Ceará"
  },
  {
   "code": "DF",
   "name": "Distrito"
  },
  {
   "code": "ES",
   "name": "Espirito"
  },
  {
   "code": "GO",
   "name": "Goiás"
  },
  {
   "code": "MA",
   "name": "Maranhão"
  },
  {
   "code": "MT",
   "name": "Mato Grosso"
  },
  {
   "code": "MS",
   "name": "Mato Grosso do Sul"
  },
  {
   "code": "MG",
   "name": "Minas Gerais"
  },
  {
   "code": "PA",
   "name": "Pará"
  },
  {
   "code": "PB",
   "name": "Paraíba"
  },
  {
   "code": "PR",
   "name": "Paraná"
  },
  {
   "code": "PE",
   "name": "Pernambuco"
  },
  {
   "code": "PI",
   "name": "Piauí"
  },
  {
   "code": "RJ",
   "name": "Rio de Janeiro"
  },
  {
   "code": "RN",
   "name": "Rio Grande do Norte"
  },
  {
   "code": "RS",
   "name": "Rio Grande do Sul"
  },
  {
   "code": "RO",
   "name": "Rondônia"
  },
  {
   "code": "RR",
   "name": "Roraima"
  },
  {
   "code": "SC",
   "name": "Santa Catarina"
  },
  {
   "code": "SP",
   "name": "São Paulo"
  },
  {
   "code": "SE",
   "name": "Sergipe"
  },
  {
   "code": "TO",
   "name": "Tocantins"
  }
 ],
 "MX": [
  {
   "code": "DIF",
   "name": "Distrito Federal"
  },
  {
   "code": "AGS",
   "name": "Aguascalientes"
  },
  {
   "code": "BCN",
   "name": "Baja California"
  },
  {
   "code": "BCS",
   "name": "Baja California Sur"
  },
  {
   "code": "CAM",
   "name": "Campeche"
  },
  {
   "code": "CHP",
   "name": "Chiapas"
  },
  {
   "code": "CHI",
   "name": "Chihuahua"
  },
  {
   "code": "COA",
   "name": "Coahuila"
  },
  {
   "code": "COL",
   "name": "Colima"
  },
  {
   "code": "DUR",
   "name": "Durango"
  },
  {
   "code": "GTO",
   "name": "Guanajuato"
  },
  {
   "code": "GRO",
   "name": "Guerrero"
  },
  {
   "code": "HGO",
   "name": "Hidalgo"
  },
  {
   "code": "JAL",
   "name": "Jalisco"
  },
  {
   "code": "MEX",
   "name": "México"
  },
  {
   "code": "MIC",
   "name": "Michoacán"
  },
  {
   "code": "MOR",
   "name": "Morelos"
  },
  {
   "code": "NAY",
   "name": "Nayarit"
  },
  {
   "code": "NLE",
   "name": "Nuevo León"
  },
  {
   "code": "OAX",
   "name": "Oaxaca"
  },
  {
   "code": "PUE",
   "name": "Puebla"
  },
  {
   "code": "QRO",
   "name": "Querétaro"
  },
  {
   "code": "ROO",
   "name": "Quintana Roo"
  },
  {
   "code": "SLP",
   "name": "San Luis Potosí"
  },
  {
   "code": "SIN",
   "name": "Sinaloa"
  },
  {
   "code": "SON",
   "name": "Sonora"
  },
  {
   "code": "TAB",
   "name": "Tabasco"
  },
  {
   "code": "TAM",
   "name": "Tamaulipas"
  },
  {
   "code": "TLX",
   "name": "Tlaxcala"
  },
  {
   "code": "VER",
   "name": "Veracruz"
  },
  {
   "code": "YUC",
   "name": "Yucatán"
  },
  {
   "code": "ZAC",
   "name": "Zacatecas"
  }
 ],
 "CA": [
  {
   "code": "AB",
   "name": "Alberta"
  },
  {
   "code": "BC",
   "name": "British Columbia"
  },
  {
   "code": "MB",
   "name": "Manitoba"
  },
  {
   "code": "NB",
   "name": "New Brunswick"
  },
  {
   "code": "NL",
   "name": "Newfoundland and Labrador"
  },
  {
   "code": "NS",
   "name": "Nova Scotia"
  },
  {
   "code": "NT",
   "name": "Northwest Territories"
  },
  {
   "code": "NU",
   "name": "Nunavut"
  },
  {
   "code": "ON",
   "name": "Ontario"
  },
  {
   "code": "PE",
   "name": "Prince Edward Island"
  },
  {
   "code": "QC",
   "name": "Quebec"
  },
  {
   "code": "SK",
   "name": "Saskatchewan"
  },
  {
   "code": "YT",
   "name": "Yukon"
  }
 ],
 "US": [
  {
   "code": "AL",
   "name": "Alabama"
  },
  {
   "code": "AK",
   "name": "Alaska"
  },
  {
   "code": "AS",
   "name": "American Samoa"
  },
  {
   "code": "AZ",
   "name": "Arizona"
  },
  {
   "code": "AR",
   "name": "Arkansas"
  },
  {
   "code": "CA",
   "name": "California"
  },
  {
   "code": "CO",
   "name": "Colorado"
  },
  {
   "code": "CT",
   "name": "Connecticut"
  },
  {
   "code": "DE",
   "name": "Delaware"
  },
  {
   "code": "DC",
   "name": "District Of Columbia"
  },
  {
   "code": "FM",
   "name": "Federated States Of Micronesia"
  },
  {
   "code": "FL",
   "name": "Florida"
  },
  {
   "code": "GA",
   "name": "Georgia"
  },
  {
   "code": "GU",
   "name": "Guam Gu"
  },
  {
   "code": "HI",
   "name": "Hawaii"
  },
  {
   "code": "ID",
   "name": "Idaho"
  },
  {
   "code": "IL",
   "name": "Illinois"
  },
  {
   "code": "IN",
   "name": "Indiana"
  },
  {
   "code": "IA",
   "name": "Iowa"
  },
  {
   "code": "KS",
   "name": "Kansas"
  },
  {
   "code": "KY",
   "name": "Kentucky"
  },
  {
   "code": "LA",
   "name": "Louisiana"
  },
  {
   "code": "ME",
   "name": "Maine"
  },
  {
   "code": "MH",
   "name": "Marshall Islands"
  },
  {
   "code": "MD",
   "name": "Maryland"
  },
  {
   "code": "MA",
   "name": "Massachusetts"
  },
  {
   "code": "MI",
   "name": "Michigan"
  },
  {
   "code": "MN",
   "name": "Minnesota"
  },
  {
   "code": "MS",
   "name": "Mississippi"
  },
  {
   "code": "MO",
   "name": "Missouri"
  },
  {
   "code": "MT",
   "name": "Montana"
  },
  {
   "code": "NE",
   "name": "Nebraska"
  },
  {
   "code": "NV",
   "name": "Nevada"
  },
  {
   "code": "NH",
   "name": "New Hampshire"
  },
  {
   "code": "NJ",
   "name": "New Jersey"
  },
  {
   "code": "NM",
   "name": "New Mexico"
  },
  {
   "code": "NY",
   "name": "New York"
  },
  {
   "code": "NC",
   "name": "North Carolina"
  },
  {
   "code": "ND",
   "name": "North Dakota"
  },
  {
   "code": "MP",
   "name": "Northern Mariana Islands"
  },
  {
   "code": "OH",
   "name": "Ohio"
  },
  {
   "code": "OK",
   "name": "Oklahoma"
  },
  {
   "code": "OR",
   "name": "Oregon"
  },
  {
   "code": "PW",
   "name": "Palau"
  },
  {
   "code": "PA",
   "name": "Pennsylvania"
  },
  {
   "code": "PR",
   "name": "Puerto Rico"
  },
  {
   "code": "RI",
   "name": "Rhode Island"
  },
  {
   "code": "SC",
   "name": "South Carolina"
  },
  {
   "code": "SD",
   "name": "South Dakota"
  },
  {
   "code": "TN",
   "name": "Tennessee"
  },
  {
   "code": "TX",
   "name": "Texas"
  },
  {
   "code": "UT",
   "name": "Utah"
  },
  {
   "code": "VT",
   "name": "Vermont"
  },
  {
   "code": "VI",
   "name": "Virgin Islands"
  },
  {
   "code": "VA",
   "name": "Virginia"
  },
  {
   "code": "WA",
   "name": "Washington"
  },
  {
   "code": "WV",
   "name": "West Virginia"
  },
  {
   "code": "WI",
   "name": "Wisconsin"
  },
  {
   "code": "WY",
   "name": "Wyoming"
  }
 ]
};

// Countries subject to GDPR: these show the privacy opt-in checkbox and send privacyOptIn.
const TRIAL_GDPR_COUNTRIES: string[] = ['AU', 'BE', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'GB', 'CA', 'BG'];

const STATE_LABELS: Record<string, string> = { CA: 'Select Province', US: 'Select State', BR: 'Select Your State', MX: 'Select Your State' }

type TrialForm = {
  firstName: string; lastName: string; company: string; email: string; phone: string;
  country: string; state: string; agreeTerms: boolean; privacyOptIn: boolean;
}

type Json = Record<string, unknown>

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// True if the license expires_date has passed, or is missing or unreadable (fails closed). Date-only values end that day.
export function isExpired(data: any): boolean {
  const raw = data?.expires_date
  let expires = NaN
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-').map(Number)
    expires = Date.UTC(y, m - 1, d + 1) - 1
  } else if (raw) {
    expires = new Date(raw).getTime()
  }
  return !Number.isFinite(expires) || expires <= Date.now()
}

function addDays(dateString: string, days: number): string {
  const date = new Date(dateString)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

// Same rules as the extension's RegisterUser.svelte. Returns the first problem, or null.
export function validateTrialForm(f: TrialForm): string | null {
  const filled = (v: string) => !!v && v.trim() !== ''
  const namePattern = /^[a-zA-Z_][a-zA-Z0-9_.-]*$/
  const companyPattern = /^[a-zA-Z0-9].*$/
  const phonePattern = /^(\+\d{1,4}\s?)?(\d{8,14})$/
  const emailRegEx = /^(([^<>()\[\]\\.,;:\s@"]+(\.[^<>()\[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/
  const isGdpr = !!f.country && TRIAL_GDPR_COUNTRIES.includes(f.country)
  const needsState = !!TRIAL_STATES[f.country]
  if (!filled(f.firstName) || !namePattern.test(f.firstName)) return 'Enter a valid first name.'
  if (!filled(f.lastName) || !namePattern.test(f.lastName)) return 'Enter a valid last name.'
  if (!filled(f.company) || !companyPattern.test(f.company)) return 'Enter a valid company name.'
  if (!emailRegEx.test(String(f.email).toLowerCase())) return 'Enter a valid email address.'
  if (!phonePattern.test(f.phone)) return 'Enter a valid phone number.'
  if (!f.country) return 'Select a country.'
  if (needsState && !f.state) return 'Select a state or province.'
  if (!f.agreeTerms) return 'You must agree to the Software License Agreement.'
  if (isGdpr && !f.privacyOptIn) return 'You must accept the Terms and Conditions and Privacy Statement.'
  return null
}

// sencha.com must not flag the email as invalid. Any error counts as invalid.
async function emailIsValid(email: string): Promise<boolean> {
  try {
    const res = await fetch(EMAIL_CHECK_URL + encodeURIComponent(email))
    if (!res.ok) return false
    const body: any = await res.json().catch(() => null)
    return body?.res?.status !== 'invalid'
  } catch { return false }
}

// Sends the lead to Sencha's Eloqua form. Same success check as the extension.
async function submitToEloqua(fields: Record<string, string | number>): Promise<boolean> {
  try {
    const form = new FormData()
    for (const [k, v] of Object.entries(fields)) form.append(k, String(v))
    const res = await fetch(ELOQUA_URL, { method: 'POST', body: form })
    if (!res.ok) return false
    return (await res.text()).includes('DefaultFormSubmitConfirmation')
  } catch { return false }
}

// Trials live in D1, in the table `trials`, keyed by the lowercase email.
let trialsReady = false
async function ensureTrialsTable(db: any): Promise<void> {
  if (trialsReady) return
  await db.prepare(`CREATE TABLE IF NOT EXISTS trials (email_key TEXT PRIMARY KEY, email TEXT NOT NULL, display_name TEXT, register_date TEXT NOT NULL, expiry_date TEXT NOT NULL, remaining_days INTEGER NOT NULL)`).run()
  trialsReady = true
}

// Account data for a trial, in the same shape as a sign-in.
function trialData(t: { email: string; display_name: string; register_date: string; expiry_date: string }, remainingDays: number): Json {
  return {
    user_type: 'user',
    display_name: t.display_name,
    email: t.email,
    register_date: t.register_date,
    license_type: 'TRIAL',
    remaining_days: remainingDays,
    expires_date: t.expiry_date,
    expiry_date: t.expiry_date,
  }
}

function daysLeft(expiry: string): number {
  const today = new Date().toISOString().slice(0, 10)
  return Math.max(0, Math.round((Date.parse(expiry) - Date.parse(today)) / 86400000))
}

// ---------------------------------------------------------------------------
// Sign-in (Pro or Enterprise): the Worker makes the two api.sencha.com calls and checks the account type
// ---------------------------------------------------------------------------
async function senchaSignIn(email: string, password: string, accountType: string): Promise<{ status: number; body: Json }> {
  const expected = LICENSE_TYPE_FOR[accountType]
  if (!expected) return { status: 400, body: { ok: false, error: 'Choose Pro or Enterprise.' } }
  let token: unknown
  try {
    const loginRes = await fetch(SENCHA_LOGIN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ key: 'sencha', returnType: 'json', scopes: 'portal_product_read', system: 'sencha', username: email, password, is_vscode: 'true' }).toString(),
    })
    if (!loginRes.ok) return { status: 502, body: { ok: false, error: `api.sencha.com/login failed with HTTP ${loginRes.status}` } }
    const loginBody: any = await loginRes.json().catch(() => undefined)
    token = loginBody?.data?.code
  } catch { return { status: 502, body: { ok: false, error: 'Sign-in failed: could not reach api.sencha.com.' } } }
  if (typeof token !== 'string' || token === '') return { status: 401, body: { ok: false, error: 'Sign-in failed. Check your email and password.' } }

  let data: any
  try {
    const myGetRes = await fetch(`${SENCHA_MYGET_URL}?sencha_api_access_token=${encodeURIComponent(token)}`, { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })
    if (!myGetRes.ok) return { status: 502, body: { ok: false, error: `api.sencha.com/v1/myget failed with HTTP ${myGetRes.status}` } }
    const myGet: any = await myGetRes.json().catch(() => undefined)
    if (!myGet?.success || !myGet.data) return { status: 401, body: { ok: false, error: 'Sign-in failed: the account could not be read.' } }
    data = myGet.data
  } catch { return { status: 502, body: { ok: false, error: 'Sign-in failed: could not reach api.sencha.com.' } } }

  // an account signs in only as its own type; nothing is returned on a mismatch
  if (data.license_type !== expected) {
    const label = accountType === 'pro' ? 'a Pro' : 'an Enterprise'
    return { status: 403, body: { ok: false, error: `This account is not ${label} account.` } }
  }
  if (isExpired(data)) return { status: 403, body: { ok: false, error: 'This license has expired.' } }
  return { status: 200, body: { ok: true, data, token } }
}

// ---------------------------------------------------------------------------
// Trial sign-up and trial sign-in (email only: a trial has no password)
// ---------------------------------------------------------------------------
async function trialSignUp(db: any, form: TrialForm): Promise<{ status: number; body: Json }> {
  const problem = validateTrialForm(form)
  if (problem) return { status: 400, body: { ok: false, error: problem } }
  const email = form.email.trim()
  if (!(await emailIsValid(email))) return { status: 400, body: { ok: false, error: 'Invalid email.' } }

  const isGdpr = TRIAL_GDPR_COUNTRIES.includes(form.country)
  const sent = await submitToEloqua({
    elqFormName: ELOQUA_FORM,
    elqSiteId: '608',
    FirstName: form.firstName,
    LastName: form.lastName,
    Company: form.company,
    Email: email,
    Phone: form.phone,
    country: form.country,
    singleCheckbox: 1,
    stateorprovince: form.state || '',
    topic: 'App-Trial',
    ...(isGdpr ? { privacyOptIn: 1 } : {}),
  })
  if (!sent) return { status: 502, body: { ok: false, error: 'Could not submit your sign-up. Please try again.' } }

  await ensureTrialsTable(db)
  const key = email.toLowerCase()
  const existing = await db.prepare('SELECT email_key FROM trials WHERE email_key = ?').bind(key).first()
  if (existing) return { status: 409, body: { ok: false, error: 'Already have a trial. Log In to continue it.' } }

  const today = new Date().toISOString().slice(0, 10)
  const expiry = addDays(today, TRIAL_DAYS)
  await db.prepare('INSERT INTO trials (email_key, email, display_name, register_date, expiry_date, remaining_days) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(key, email, form.firstName, today, expiry, TRIAL_DAYS).run()
  return { status: 200, body: { ok: true, data: trialData({ email, display_name: form.firstName, register_date: today, expiry_date: expiry }, TRIAL_DAYS) } }
}

async function trialSignIn(db: any, emailInput: string): Promise<{ status: number; body: Json }> {
  const email = String(emailInput ?? '').trim()
  if (!email) return { status: 400, body: { ok: false, error: 'Enter the email you signed up with.' } }
  await ensureTrialsTable(db)
  const t: any = await db.prepare('SELECT email, display_name, register_date, expiry_date FROM trials WHERE email_key = ?').bind(email.toLowerCase()).first()
  if (!t) return { status: 404, body: { ok: false, error: 'No trial was found for this email. Start a new trial instead.' } }
  const data = trialData(t, daysLeft(t.expiry_date))
  if (isExpired(data)) return { status: 403, body: { ok: false, error: 'This trial has expired.' } }
  return { status: 200, body: { ok: true, data } }
}

// ---------------------------------------------------------------------------
// Routes. Call registerSenchaLoginRoutes(app) from the Worker's Hono app (app: Hono, env.DB is the D1 binding).
// ---------------------------------------------------------------------------
export function registerSenchaLoginRoutes(app: any): void {
  // the country, state and GDPR lists and the state labels for the trial form
  app.get('/api/sencha-register-options', (c: any) => c.json({
    ok: true,
    countries: TRIAL_COUNTRIES,
    states: TRIAL_STATES,
    gdprCountries: TRIAL_GDPR_COUNTRIES,
    stateLabels: STATE_LABELS,
  }))

  // Pro or Enterprise sign-in: { email, password, accountType }
  app.post('/api/sencha-login', async (c: any) => {
    let body: any
    try { body = await c.req.json() } catch { return c.json({ ok: false, error: 'Invalid request body' }, 400) }
    const email = typeof body.email === 'string' ? body.email.trim() : ''
    const password = typeof body.password === 'string' ? body.password : ''
    const accountType = typeof body.accountType === 'string' ? body.accountType : ''
    if (!email || !password) return c.json({ ok: false, error: 'Enter both an email and a password.' }, 400)
    const r = await senchaSignIn(email, password, accountType)
    return c.json(r.body, r.status)
  })

  // Trial sign-up: the form fields (see TrialForm)
  app.post('/api/sencha-trial', async (c: any) => {
    if (!c.env.DB) return c.json({ ok: false, error: 'Hub database binding is not configured' }, 503)
    let body: any
    try { body = await c.req.json() } catch { return c.json({ ok: false, error: 'Invalid request body' }, 400) }
    const form: TrialForm = {
      firstName: String(body.firstName ?? ''), lastName: String(body.lastName ?? ''), company: String(body.company ?? ''),
      email: String(body.email ?? ''), phone: String(body.phone ?? ''), country: String(body.country ?? ''),
      state: String(body.state ?? ''), agreeTerms: body.agreeTerms === true, privacyOptIn: body.privacyOptIn === true,
    }
    try {
      const r = await trialSignUp(c.env.DB, form)
      return c.json(r.body, r.status)
    } catch {
      return c.json({ ok: false, error: 'Failed to save the trial' }, 500)
    }
  })

  // Trial sign-in for an existing trial: { email }
  app.post('/api/sencha-trial-login', async (c: any) => {
    if (!c.env.DB) return c.json({ ok: false, error: 'Hub database binding is not configured' }, 503)
    let body: any
    try { body = await c.req.json() } catch { return c.json({ ok: false, error: 'Invalid request body' }, 400) }
    try {
      const r = await trialSignIn(c.env.DB, typeof body.email === 'string' ? body.email : '')
      return c.json(r.body, r.status)
    } catch {
      return c.json({ ok: false, error: 'Failed to read the trial' }, 500)
    }
  })
}
