export interface ExtractedOfferFields {
  customer_name?: string;
  customer_email?: string;
  customer_phone?: string;
  installation_address?: string;
  postal_code?: string;
  city?: string;
  indoor_unit_count?: number;
  outdoor_unit_count?: number;
  product_name?: string;
}

function clean(value: string | undefined): string | undefined {
  const result = value?.replace(/\s+/g, ' ').replace(/^[\s:;,-]+|[\s;|]+$/g, '').trim();
  return result && result.length <= 180 ? result : undefined;
}

function labeledValue(text: string, labels: string): string | undefined {
  const pattern = new RegExp(`(?:^|\\s)(?:${labels})\\s*[:：-]\\s*(.{2,180}?)(?=\\s+(?:${labels}|Klant(?:naam)?|Naam klant|Werfadres|Installatieadres|Adres installatie|E-?mail|Telefoon|Gsm|Mobiel|Binnenunits?|Buitenunits?|Product|Toestel|Model|Offertedatum|Datum)\\s*[:：-]|$)`, 'i');
  return clean(text.match(pattern)?.[1]);
}

export function extractOfferFields(rawText: string): ExtractedOfferFields {
  const text = rawText.replace(/\s+/g, ' ').slice(0, 100_000);
  const fields: ExtractedOfferFields = {};
  fields.customer_name = labeledValue(text, 'Klantnaam|Naam klant|Klant');
  fields.customer_email = clean(text.match(/(?:E-?mail|E-mailadres)\s*[:：-]\s*([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i)?.[1]);
  fields.customer_phone = clean(text.match(/(?:Telefoon(?:nummer)?|Gsm|Mobiel)\s*[:：-]\s*([+\d][+\d\s()./-]{7,20})/i)?.[1])?.replace(/[().\s/-]/g, '');

  const address = labeledValue(text, 'Werfadres|Installatieadres|Adres installatie');
  if (address) {
    const locality = address.match(/^(.*?)(?:,\s*|\s+)(\d{4})\s+([\p{L}][\p{L}'’-]*(?:\s+[\p{L}][\p{L}'’-]*){0,3})$/u);
    if (locality) {
      fields.installation_address = clean(locality[1]);
      fields.postal_code = locality[2];
      fields.city = clean(locality[3]);
    } else {
      fields.installation_address = address;
    }
  }

  const indoor = text.match(/(?:Aantal\s+)?(?:binnenunits?|binnen-units?|indoor units?)\s*[:x-]?\s*(\d{1,2})\b/i)?.[1];
  const outdoor = text.match(/(?:Aantal\s+)?(?:buitenunits?|buiten-units?|outdoor units?)\s*[:x-]?\s*(\d{1,2})\b/i)?.[1];
  if (indoor && Number(indoor) <= 20) fields.indoor_unit_count = Number(indoor);
  if (outdoor && Number(outdoor) <= 10) fields.outdoor_unit_count = Number(outdoor);
  fields.product_name = labeledValue(text, 'Product|Toestel|Model');
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as ExtractedOfferFields;
}
