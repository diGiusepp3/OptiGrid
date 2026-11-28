import csv
import datetime as dt
import json
import pathlib
import re
import unicodedata

ROOT = pathlib.Path(r"C:\Users\matthias\Downloads")
OFFERS_FILE = ROOT / "Offertes.csv"
TICKET_FILES = [ROOT / "Bonnen(1).csv", ROOT / "Bonnen(2).csv", ROOT / "Bonnen.csv"]
OUTPUT = pathlib.Path.home() / "AppData" / "Local" / "Temp" / "favorcool-fictional-orders.json"

ALIASES = [
    "Coole Favor", "Cold Joe", "Airco Andy", "Brrruno Blazer", "Mila Multisplit",
    "Sven Split", "Tine Thermostaat", "Frits Frost", "Koen Koudfront", "IJsbeer Inge",
    "Ventiel Vinnie", "Dewi Dauwpunt", "Chill Bill", "Frisse Frida", "Kelvin Kevin",
    "Koude Kaat", "Brrrenda Blaast", "Condens-Cindy", "Turbo Tuur", "Leiding-Lotte",
    "Vacuüm-Victor", "Flens-Fleur", "Druktest Dirk", "Montage-Mo", "Split-Sofie",
]
LOCATIONS = [
    ("1000", "Brussel"), ("2000", "Antwerpen"), ("3000", "Leuven"),
    ("3500", "Hasselt"), ("4000", "Luik"), ("5000", "Namen"),
    ("6000", "Charleroi"), ("8000", "Brugge"), ("9000", "Gent"),
]


def read_export(path):
    with path.open("r", encoding="utf-8-sig", newline="") as stream:
        stream.readline()  # Excel's sep=, marker
        return list(csv.DictReader(stream))


def normalize(value):
    value = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode().casefold()
    return re.sub(r"[^a-z0-9]+", "", value)


def parse_date(value):
    value = (value or "").strip()
    for pattern in ("%d/%m/%Y", "%Y-%m-%d", "%d/%m/%Y %H:%M", "%Y-%m-%d %H:%M:%S"):
        try:
            return dt.datetime.strptime(value[:19], pattern).date()
        except ValueError:
            pass
    return None


def matching_terms(text):
    text = text or ""
    terms = []
    for label, pattern in [
        ("Monoblock", r"monoblock"),
        ("Warmtepomp", r"warmtepomp|heat\s*pump"),
        ("Thuisbatterij", r"thuisbatterij|home\s*battery"),
        ("Zonnepanelen", r"zonnepaneel|solar"),
        ("Laadpaal", r"laadpaal|ev\s*charger"),
        ("Onderhoud", r"onderhoud|maintenance"),
        ("Reparatie", r"herstelling|reparatie|storing"),
    ]:
        if re.search(pattern, text, re.I):
            terms.append(label)
    return terms


def candidate_ticket(offer, tickets):
    # Only a lead for review: exact contact + completed air-conditioning + ticket date after quote.
    contact_key = normalize(offer.get("Contact"))
    offer_date = parse_date(offer.get("Datum"))
    if not contact_key:
        return None
    candidates = []
    for ticket in tickets:
        if normalize(ticket.get("Contact")) != contact_key:
            continue
        if normalize(ticket.get("Type")) != "airconditioning" or normalize(ticket.get("Status")) != "voltooid":
            continue
        ticket_date = parse_date(ticket.get("Aangemaakt op"))
        if offer_date and ticket_date and ticket_date < offer_date:
            continue
        candidates.append(ticket)
    return candidates[0] if len(candidates) == 1 else None


def ticket_summary(ticket):
    text = (ticket.get("Korte omschrijving") or "") + " " + (ticket.get("Instructies uitvoerder") or "")
    codes = sorted({code for code in re.findall(r"\b[A-Z]{2,5}[- ]?\d{2,5}[A-Z0-9]*\b", text.upper()) if not code.startswith("OFF")})
    facts = []
    if re.search(r"single\s*split|single.?split", text, re.I):
        facts.append("single-split-term vermeld")
    if re.search(r"multi\s*split|multi.?split", text, re.I):
        facts.append("multisplit-term vermeld")
    if re.search(r"leiding|condens|afvoer", text, re.I):
        facts.append("aandacht voor leiding/condensafvoer")
    if re.search(r"elektr|stroom|zekering|voeding", text, re.I):
        facts.append("elektrisch aandachtspunt vermeld")
    if codes:
        facts.append("codeachtige bronverwijzingen " + ", ".join(codes) + " (betekenis niet gevalideerd)")
    missing = []
    if not re.search(r"\b\d+\s*(?:bu|binnenunits?)\b", text, re.I):
        missing.append("aantal binnenunits ontbreekt")
    if not re.search(r"\b\d+\s*buitenunits?\b", text, re.I):
        missing.append("aantal buitenunits ontbreekt")
    if not re.search(r"\b\d+\s*(?:min|uur|uren)\b", text, re.I):
        missing.append("duur ontbreekt")
    return "Voltooide aircobon als mogelijke match op contact en datum; geen offertennummer in bon. " + "; ".join(facts + missing) + ". Menselijke controle vereist."


def main():
    offers = read_export(OFFERS_FILE)
    tickets = [row for path in TICKET_FILES for row in read_export(path)]
    # Deduplicate ticket snapshots by internal ID, keeping the most recently enumerated export row.
    unique = {row.get("Id"): row for row in tickets if row.get("Id")}
    unique_tickets = list(unique.values())

    # Only create one possible completed-bon lead if a single unique accepted quote has a single ticket match.
    winning = [offer for offer in offers if normalize(offer.get("Status")) == "gewonnen"]
    leads = [(offer, candidate_ticket(offer, unique_tickets)) for offer in winning]
    leads = [(offer, ticket) for offer, ticket in leads if ticket]
    possible_completed = leads[0][0] if len(leads) == 1 else None

    records = []
    for index, offer in enumerate(offers, start=1):
        number = (offer.get("Nummer") or "").strip()
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", number):
            raise ValueError("Een offerte bevat een onbruikbaar bronnummer; import afgebroken.")
        source_status = (offer.get("Status") or "Onbekend").strip()
        title_and_project = (offer.get("Titel") or "") + " " + (offer.get("Project") or "")
        tags = matching_terms(title_and_project)
        products = []
        category_review = any(tag != "Monoblock" for tag in tags)
        description = [
            "FICTIEVE TESTORDER — klant, contactgegevens en adres zijn synthetisch.",
            "Scenario-aanname van gebruiker: offerte geldt als gewonnen; dit is niet als werkelijk order bevestigd.",
            f"Bron: Offertes.csv; bronstatus in export: {source_status}; offertedatum: {(offer.get('Datum') or 'Onbekend').strip()}.",
            "Offertetitelcategorie: airco.",
            "CSV bevat geen uitgesplitste toestelregels, aantallen binnen-/buitenunits, installatieduur of ploegbezetting; die blijven onbekend.",
        ]
        if tags:
            description.append("Projecttrefwoorden voor controle: " + ", ".join(tags) + "; categorie niet automatisch gewijzigd.")

        is_bon_lead = possible_completed is offer
        status = "wacht_op_info" if is_bon_lead or category_review else "ongepland"
        if is_bon_lead:
            ticket = leads[0][1]
            description.append(ticket_summary(ticket))
        if category_review:
            description.append("Controleer de genoemde projecttrefwoorden voordat dit dossier in de aircoplanning gaat.")

        alias = ALIASES[(index - 1) % len(ALIASES)]
        postal_code, city = LOCATIONS[(index - 1) % len(LOCATIONS)]
        records.append({
            "id": "fc_scenario_quote_" + normalize(number),
            "reference_code": "SIM-" + number,
            "customer_name": f"FICTIEF · {alias} {index:03d}",
            "customer_email": f"klant{index:03d}@example.invalid",
            "customer_phone": "",
            "installation_address": f"OptiGrid Teststraat {index:03d}",
            "postal_code": postal_code,
            "city": city,
            "description": " ".join(description),
            "products": products,
            "indoor_unit_count": None,
            "outdoor_unit_count": None,
            "technical_requirements": [],
            "required_skills": [],
            "required_resources": [],
            "estimated_duration_minutes": None,
            "suggested_team_size": None,
            "customer_preferences": "FICTIEVE TESTDATA. Alle klantgegevens zijn gegenereerd. Scenario-aanname ‘gewonnen’ volgens gebruiker; bevestiging en technische specificaties blijven te controleren.",
            "planning_status": status,
            "priority": "normaal",
            "source": "csv_import",
            "fictional_test_data": True,
            "source_status": source_status,
            "possible_completed_bon": is_bon_lead,
        })

    if len(records) != 349 or len({item["reference_code"] for item in records}) != len(records):
        raise ValueError("Verwachtte 349 unieke offertes niet bevestigd; import afgebroken.")

    # The generated payload must never contain raw source customer or address fields.
    serialized = json.dumps(records, ensure_ascii=False)
    forbidden = set()
    for offer in offers:
        for key in ("Contact", "Bestemd voor", "Bedrijf", "Contact Klantnummer", "Bedrijf Klantnummer"):
            value = (offer.get(key) or "").strip()
            if len(value) >= 4:
                forbidden.add(value.casefold())
    for token in forbidden:
        if token in serialized.casefold():
            raise ValueError("Privacycontrole faalde; bronklantveld gevonden in payload.")

    OUTPUT.write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8")
    print({
        "generated_records": len(records),
        "assumed_won": len(records),
        "source_status_counts": {status: sum(1 for offer in offers if (offer.get("Status") or "Onbekend").strip() == status) for status in sorted({(offer.get("Status") or "Onbekend").strip() for offer in offers})},
        "possible_completed_bon_leads": sum(1 for row in records if row["possible_completed_bon"]),
        "needs_review": sum(1 for row in records if row["planning_status"] == "wacht_op_info"),
        "unknown_unit_duration_team_fields": len(records),
        "payload": str(OUTPUT),
    })


if __name__ == "__main__":
    main()
