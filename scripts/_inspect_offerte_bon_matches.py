import collections
import csv
import pathlib
import re
import unicodedata

ROOT = pathlib.Path(r"C:\Users\matthias\Downloads")


def read(name):
    with (ROOT / name).open("r", encoding="utf-8-sig", newline="") as stream:
        stream.readline()  # Excel's sep=, marker
        return list(csv.DictReader(stream))


def norm(value):
    value = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode().casefold()
    return re.sub(r"[^a-z0-9]+", "", value)


offers = read("Offertes.csv")
ticket_files = ["Bonnen(1).csv", "Bonnen(2).csv", "Bonnen.csv"]
tickets_by_file = {name: read(name) for name in ticket_files}
unique_tickets = {row.get("Id", ""): row for rows in tickets_by_file.values() for row in rows if row.get("Id")}
ticket_rows = list(unique_tickets.values())

print({"offers": len(offers), "ticket_rows": {name: len(rows) for name, rows in tickets_by_file.items()}, "unique_ticket_ids": len(unique_tickets)})
print("offer_status_counts", dict(collections.Counter((r.get("Status") or "").strip() for r in offers)))
print("offer_number_unique", len({norm(r.get("Nummer")) for r in offers if norm(r.get("Nummer"))}))
offer_texts = [(row.get("Titel") or "") + " " + (row.get("Project") or "") for row in offers]
for label, pattern in {
    "airco": r"airco|airconditioning",
    "monoblock": r"monoblock",
    "single_split": r"single\s*split|single.?split",
    "multi_split": r"multi\s*split|multi.?split",
    "heat_pump": r"warmtepomp|heat\s*pump",
    "solar": r"zonnepaneel|solar",
    "battery": r"thuisbatterij|home\s*battery",
    "charger": r"laadpaal|ev\s*charger",
    "maintenance_or_repair": r"onderhoud|herstelling|reparatie|storing",
    "unit_count_explicit": r"\b\d+\s*(?:bu|binnenunits?|buitenunits?)\b",
    "duration_explicit": r"\b\d+\s*(?:min|uur|uren)\b",
}.items():
    print("offer_signal", label, sum(bool(re.search(pattern, text, re.I)) for text in offer_texts))
print("ticket_status_counts", dict(collections.Counter((r.get("Status") or "").strip() for r in ticket_rows)))
print("ticket_type_counts", dict(collections.Counter((r.get("Type") or "").strip() for r in ticket_rows)))

ticket_numbers = {norm(row.get("Nummer")) for row in ticket_rows if norm(row.get("Nummer"))}
ticket_text_tokens = set()
ticket_text_values = []
for ticket in ticket_rows:
    text = (ticket.get("Korte omschrijving") or "") + " " + (ticket.get("Instructies uitvoerder") or "")
    normalized_text = norm(text)
    ticket_text_values.append(normalized_text)
    ticket_text_tokens.update(norm(token) for token in re.findall(r"[\w-]+", text, re.UNICODE) if len(token) >= 3)
for field in ["Nummer", "Project", "Titel"]:
    values = [norm(row.get(field)) for row in offers if norm(row.get(field))]
    exact = sum(value in ticket_numbers for value in values)
    text_match = sum(value in ticket_text_tokens for value in values)
    print("offer_field_link", field, {"exact_ticket_number": exact, "mentioned_in_ticket_text": text_match})

for field in ["Bedrijf", "Contact"]:
    ticket_index = collections.defaultdict(set)
    for row in ticket_rows:
        value = norm(row.get(field))
        if value:
            ticket_index[value].add(row["Id"])
    matches = [ticket_index.get(norm(offer.get(field)), set()) for offer in offers if norm(offer.get(field))]
    print("weak_customer_link", field, {"any": sum(bool(ids) for ids in matches), "unique_ticket": sum(len(ids) == 1 for ids in matches), "multiple_tickets": sum(len(ids) > 1 for ids in matches)})

# Accepted quotations only: test whether the contact links to completed airco work orders.
def parse_date(value):
    value = (value or "").strip()
    for fmt in ("%d/%m/%Y", "%d/%m/%Y %H:%M", "%Y-%m-%d", "%Y-%m-%d %H:%M:%S"):
        try:
            return __import__("datetime").datetime.strptime(value[:19], fmt).date()
        except ValueError:
            pass
    return None

accepted = [offer for offer in offers if norm(offer.get("Status")) == "gewonnen"]
accepted_candidates = []
for offer in accepted:
    contact = norm(offer.get("Contact"))
    offer_date = parse_date(offer.get("Datum"))
    candidates = [ticket for ticket in ticket_rows if contact and norm(ticket.get("Contact")) == contact]
    after_date = [ticket for ticket in candidates if not offer_date or not parse_date(ticket.get("Aangemaakt op")) or parse_date(ticket.get("Aangemaakt op")) >= offer_date]
    completed_airco_candidates = [ticket for ticket in after_date if norm(ticket.get("Status")) == "voltooid" and norm(ticket.get("Type")) == "airconditioning"]
    accepted_candidates.append(completed_airco_candidates)
    print("accepted_offer_link", {"contact_ticket_candidates": len(candidates), "created_on_or_after_offer": len(after_date), "completed_airco_candidates": len(completed_airco_candidates)})

linked_airco = {ticket["Id"]: ticket for group in accepted_candidates for ticket in group}
linked_text = [(ticket.get("Korte omschrijving") or "") + " " + (ticket.get("Instructies uitvoerder") or "") for ticket in linked_airco.values()]
print("accepted_offers", len(accepted), "unique_completed_airco_ticket_candidates", len(linked_airco))
for label, pattern in {
    "single_split": r"single\s*split|single.?split",
    "multi_split": r"multi\s*split|multi.?split",
    "bu_or_indoor": r"binnenunit|indoor|\bbu\b",
    "duration_like": r"\b\d+\s*(?:min|uur|uren)\b",
    "two_indoor_units": r"\b2\s*(?:bu|binnenunits?)\b",
    "mentions_material_or_model": r"\b(?:msz|mhi|daikin|mitsubishi|lg|tosh\w*|flare|leiding|buitenunit|binnenunit)\b",
}.items():
    print("accepted_ticket_signal", label, sum(bool(re.search(pattern, text, re.I)) for text in linked_text))
for ticket in linked_airco.values():
    text = (ticket.get("Korte omschrijving") or "") + " " + (ticket.get("Instructies uitvoerder") or "")
    skus = [sku for sku in re.findall(r"\b[A-Z]{2,5}[- ]?\d{2,5}[A-Z0-9]*\b", text.upper()) if not sku.startswith("OFF")]
    safe_features = {
        "airco_installation": bool(re.search(r"airco|airconditioning", text, re.I)),
        "single_split_mentioned": bool(re.search(r"single\s*split|single.?split", text, re.I)),
        "multi_split_mentioned": bool(re.search(r"multi\s*split|multi.?split", text, re.I)),
        "indoor_unit_count_explicit": bool(re.search(r"\b\d+\s*(?:bu|binnenunits?)\b", text, re.I)),
        "outdoor_unit_count_explicit": bool(re.search(r"\b\d+\s*buitenunits?\b", text, re.I)),
        "duration_explicit": bool(re.search(r"\b\d+\s*(?:min|uur|uren)\b", text, re.I)),
        "pipe_or_condensate_notes": bool(re.search(r"leiding|condens|afvoer", text, re.I)),
        "electrical_notes": bool(re.search(r"elektr|stroom|zekering|voeding", text, re.I)),
        "access_or_height_notes": bool(re.search(r"bereikbaar|hoogte|ladder|dak|steiger", text, re.I)),
        "instruction_length_chars": len(ticket.get("Instructies uitvoerder") or ""),
    }
    print("anonymized_candidate_content", {"type": ticket.get("Type"), "status": ticket.get("Status"), "high_priority": ticket.get("Hoge prioriteit"), "features": safe_features, "model_like_codes": sorted(set(skus))})

completed_airco = [row for row in ticket_rows if norm(row.get("Type")) == "airconditioning" and norm(row.get("Status")) in {"voltooid", "afgewerkt", "completed"}]
combined = [(row.get("Korte omschrijving") or "") + " " + (row.get("Instructies uitvoerder") or "") for row in completed_airco]
print("completed_airco_unique_tickets", len(completed_airco))
for label, pattern in {
    "single_split": r"single\s*split|single.?split",
    "multi_split": r"multi\s*split|multi.?split",
    "indoor_unit": r"binnenunit|indoor|\bbu\b",
    "duration_like": r"\b\d+\s*(?:min|uur|uren)\b",
    "two_indoor_units": r"\b2\s*(?:bu|binnenunits?)\b",
    "repair_or_maintenance": r"onderhoud|herstelling|reparatie|storing",
}.items():
    print("airco_text_signal", label, sum(bool(re.search(pattern, text, re.I)) for text in combined))
