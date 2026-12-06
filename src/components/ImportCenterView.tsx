import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Filter,
  History,
  Layers,
  Play,
  PlusCircle,
  Save,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import Papa from 'papaparse';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import { exportBelgianCsv, formatDateTimeBE } from '../lib/format';
import type { ImportHistoryEntry, ImportProfile } from '../types';

export type ImportEntityType = 'technicians' | 'teams' | 'devices' | 'jobs' | 'warehouses' | 'vehicles' | 'tools';

interface ImportCenterViewProps {
  companyId: string;
  initialEntityType?: ImportEntityType;
  onRefresh: () => Promise<void>;
  onNavigateJobs?: () => void;
  onStartPlanning?: () => void;
}

const ENTITY_LABELS: Record<ImportEntityType, string> = {
  jobs: 'Opdrachten',
  technicians: 'Techniekers',
  teams: 'Teams / Ploegen',
  devices: 'Toestellen',
  warehouses: 'Magazijnen',
  vehicles: 'Voertuigen',
  tools: 'Gereedschappen',
};

const TARGET_FIELDS: Record<
  ImportEntityType,
  { value: string; label: string; required?: boolean; numeric?: boolean; duration?: boolean }[]
> = {
  jobs: [
    { value: '', label: '— Negeren —' },
    { value: 'reference_code', label: 'Referentiecode' },
    { value: 'customer_name', label: 'Klantnaam *', required: true },
    { value: 'customer_email', label: 'E-mail' },
    { value: 'customer_phone', label: 'Telefoon' },
    { value: 'installation_address', label: 'Installatieadres' },
    { value: 'postal_code', label: 'Postcode' },
    { value: 'city', label: 'Gemeente' },
    { value: 'description', label: 'Omschrijving' },
    { value: 'product_name', label: 'Toestel / Productnaam' },
    { value: 'indoor_unit_count', label: 'Aantal binnenunits (BU)', numeric: true },
    { value: 'outdoor_unit_count', label: 'Aantal buitenunits', numeric: true },
    { value: 'estimated_duration_minutes', label: 'Geschatte duur (min / uren)', duration: true },
    { value: 'suggested_team_size', label: 'Ploegsterkte (pers.)', numeric: true },
    { value: 'required_skills', label: 'Vereiste competenties (komma)' },
    { value: 'customer_preferences', label: 'Klantvoorkeuren' },
    { value: 'priority', label: 'Prioriteit (normaal/hoog/dringend)' },
    { value: '__extra__', label: '+ Bewaren als extra info in omschrijving' },
  ],
  technicians: [
    { value: '', label: '— Negeren —' },
    { value: 'name', label: 'Naam *', required: true },
    { value: 'employment_type', label: 'Statuut (werknemer/onderaannemer)' },
    { value: 'main_warehouse', label: 'Hoofdmagazijn (naam)' },
    { value: 'start_location', label: 'Startlocatie' },
    { value: 'availability_notes', label: 'Beschikbaarheid / starturen' },
    { value: 'operational_restrictions', label: 'Regio, unitlimiet of planningsrestricties' },
    { value: 'skills', label: 'Competenties (komma)' },
    { value: 'supported_brands', label: 'Ondersteunde merken' },
    { value: 'daily_capacity_hours', label: 'Dagcapaciteit (u)', numeric: true },
    { value: 'experience_years', label: 'Ervaring (jaren)', numeric: true },
    { value: 'notes', label: 'Notities' },
    { value: '__extra__', label: '+ Bewaren als extra info in notities' },
  ],
  teams: [
    { value: '', label: '— Negeren —' },
    { value: 'name', label: 'Teamnaam *', required: true },
    { value: 'team_type', label: 'Teamtype (vast/dynamisch)' },
    { value: 'lead_technician', label: 'Teamleider (naam)' },
    { value: 'member_names', label: 'Leden (namen, komma)' },
    { value: 'base_warehouse', label: 'Basismagazijn (naam)' },
    { value: 'notes', label: 'Notities' },
    { value: '__extra__', label: '+ Bewaren als extra info in notities' },
  ],
  devices: [
    { value: '', label: '— Negeren —' },
    { value: 'brand', label: 'Merk *', required: true },
    { value: 'model', label: 'Model *', required: true },
    { value: 'product_category', label: 'Productcategorie' },
    { value: 'unit_type', label: 'Unittype (binnenunit/buitenunit/set)' },
    { value: 'split_type', label: 'Split-type (single-split/multi-split)' },
    { value: 'capacity_kw', label: 'Vermogen (kW)', numeric: true },
    { value: 'dimensions', label: 'Afmetingen' },
    { value: 'weight_kg', label: 'Gewicht (kg)', numeric: true },
    { value: 'historical_duration_minutes', label: 'Installatieduur (min / uren)', duration: true },
    { value: 'required_skills', label: 'Vereiste competenties' },
    { value: '__extra__', label: '— Negeren —' },
  ],
  warehouses: [
    { value: '', label: '— Negeren —' },
    { value: 'name', label: 'Magazijnnaam *', required: true },
    { value: 'address', label: 'Adres' },
    { value: 'postal_code', label: 'Postcode' },
    { value: 'city', label: 'Gemeente' },
    { value: 'opening_hours', label: 'Openingsuren' },
    { value: 'logistics_notes', label: 'Logistieke info' },
    { value: '__extra__', label: '+ Bewaren in logistieke info' },
  ],
  vehicles: [
    { value: '', label: '— Negeren —' },
    { value: 'name', label: 'Voertuignaam *', required: true },
    { value: 'license_plate', label: 'Nummerplaat' },
    { value: 'vehicle_type', label: 'Voertuigtype' },
    { value: 'home_warehouse', label: 'Magazijn (naam)' },
    { value: 'assigned_technician', label: 'Toegewezen technieker' },
    { value: 'has_ladder_rack', label: 'Ladderrek (ja/nee)' },
    { value: 'payload_kg', label: 'Laadvermogen (kg)', numeric: true },
    { value: 'status', label: 'Status' },
    { value: 'notes', label: 'Notities' },
    { value: '__extra__', label: '+ Bewaren in notities' },
  ],
  tools: [
    { value: '', label: '— Negeren —' },
    { value: 'name', label: 'Gereedschapsnaam *', required: true },
    { value: 'category', label: 'Categorie' },
    { value: 'serial_number', label: 'Serienummer' },
    { value: 'warehouse', label: 'Magazijn (naam)' },
    { value: 'requires_certification', label: 'Attest vereist (ja/nee)' },
    { value: 'status', label: 'Status' },
    { value: 'notes', label: 'Notities' },
    { value: '__extra__', label: '+ Bewaren in notities' },
  ],
};

function isValidFlexibleNumber(raw: string): boolean {
  const cleaned = raw.trim().replace(/[^\d,.-]/g, '').replace(',', '.');
  if (!cleaned) return false;
  return !Number.isNaN(Number(cleaned));
}

function isValidDuration(raw: string): boolean {
  const s = raw.trim().toLowerCase();
  if (!s) return true;
  if (/^(\d{1,2})\s*[uh:]\s*(\d{1,2})?$/.test(s)) return true;
  return isValidFlexibleNumber(s);
}

function delimiterDisplay(d: string | null): string {
  if (!d) return '';
  if (d === '\t') return 'Tab (Excel/Sheets)';
  if (d === ';') return 'Puntkomma (;)';
  if (d === ',') return 'Komma (,)';
  if (d === '|') return 'Pipe (| / Markdown)';
  if (d === 'html') return 'HTML-tabel';
  return d;
}

export const ImportCenterView: React.FC<ImportCenterViewProps> = ({
  companyId,
  initialEntityType,
  onRefresh,
  onNavigateJobs,
  onStartPlanning,
}) => {
  const [entityType, setEntityType] = useState<ImportEntityType>(initialEntityType || 'jobs');
  const [delimiter, setDelimiter] = useState(''); // Default: auto-detect (Tab, ;, ,, |, HTML, Markdown)
  const [detectedDelimiter, setDetectedDelimiter] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [filename, setFilename] = useState('handmatige_invoer.csv');
  const [format, setFormat] = useState<'csv' | 'excel' | 'json'>('csv');

  // Keep raw file payload in memory only during active import so user can switch Excel sheets or header row live
  const lastUploadRef = useRef<{
    format: 'csv' | 'excel' | 'json';
    filename: string;
    base64?: string;
    text?: string;
  } | null>(null);

  const [parsed, setParsed] = useState<{
    headers: string[];
    rows: Record<string, any>[];
    total_rows: number;
    sheet_names?: string[];
    selected_sheet?: string | null;
    detected_header_row?: number;
    raw_preview_rows?: string[][];
  } | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [profileName, setProfileName] = useState('');
  const [profiles, setProfiles] = useState<ImportProfile[]>([]);
  const [history, setHistory] = useState<ImportHistoryEntry[]>([]);
  const [resultMsg, setResultMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
    entityType?: ImportEntityType;
    warnings?: string[];
  } | null>(null);
  const [onlyErrorsFilter, setOnlyErrorsFilter] = useState(false);
  const [page, setPage] = useState(0);
  const [committing, setCommitting] = useState(false);
  const [aiMappingBusy, setAiMappingBusy] = useState(false);
  const [editingCell, setEditingCell] = useState<{ rowIdx: number; col: string } | null>(null);

  useEffect(() => {
    if (initialEntityType) {
      setEntityType(initialEntityType);
      setParsed(null);
      setResultMsg(null);
    }
  }, [initialEntityType]);

  const loadMeta = async () => {
    const [p, h] = await Promise.all([api.getImportProfiles(companyId), api.getImportHistory(companyId)]);
    setProfiles(p);
    setHistory(h);
  };

  useEffect(() => {
    loadMeta();
  }, [companyId]);

  const runServerParse = async (opts: {
    fmt: 'csv' | 'excel' | 'json';
    fname: string;
    base64?: string;
    text?: string;
    sheetName?: string;
    headerRowIndex?: number;
    targetEntity?: ImportEntityType;
  }) => {
    const ent = opts.targetEntity || entityType;
    lastUploadRef.current = {
      format: opts.fmt,
      filename: opts.fname,
      base64: opts.base64,
      text: opts.text,
    };
    const res = await api.parseImport({
      company_id: companyId,
      entity_type: ent,
      filename: opts.fname,
      format: opts.fmt,
      base64_data: opts.base64,
      text_content: opts.text,
      delimiter: delimiter || undefined,
      sheet_name: opts.sheetName,
      header_row_index: opts.headerRowIndex,
    });
    setFormat(opts.fmt);
    setFilename(opts.fname);
    setDetectedDelimiter(res.detected_delimiter || null);
    setParsed({
      headers: res.headers,
      rows: res.rows,
      total_rows: res.total_rows,
      sheet_names: res.sheet_names,
      selected_sheet: res.selected_sheet,
      detected_header_row: res.detected_header_row,
      raw_preview_rows: res.raw_preview_rows,
    });
    setMapping(res.suggestedMapping || {});
    setOnlyErrorsFilter(false);
    setPage(0);
  };

  const handleDownloadTemplate = () => {
    if (entityType === 'jobs') {
      exportBelgianCsv(
        'optigrid_sjabloon_opdrachten.csv',
        [
          'Referentie',
          'Klantnaam',
          'Email',
          'Telefoon',
          'Adres',
          'Postcode',
          'Gemeente',
          'Omschrijving',
          'Toestel',
          'BU',
          'Buitenunits',
          'Duur_min',
          'Ploegsterkte',
          'Competenties',
          'Klantvoorkeuren',
          'Prioriteit',
        ],
        [
          [
            'SAMPLE-001',
            'Voorbeeldklant',
            'klant@example.invalid',
            '',
            'Voorbeeldstraat 1',
            '',
            '',
            'Single-split woonkamer gelijkvloers, doorvoer buitenmuur',
            'Daikin Perfera FTXM35A',
            1,
            1,
            240,
            1,
            'Koeltechnisch certificaat cat. I, Single-split',
            'Bij voorkeur voormiddag',
            'normaal',
          ],
        ]
      );
    } else if (entityType === 'technicians') {
      exportBelgianCsv(
        'optigrid_sjabloon_techniekers.csv',
        ['Naam', 'Statuut', 'Hoofdmagazijn', 'Startlocatie', 'Competenties', 'Merken', 'Dagcapaciteit', 'Ervaring'],
        [['Voorbeeldtechnieker', 'werknemer', '', '', 'Koeltechnisch certificaat cat. I, Single-split', 'Voorbeeldmerk', 8, 6]]
      );
    } else if (entityType === 'teams') {
      exportBelgianCsv(
        'optigrid_sjabloon_teams.csv',
        ['Teamnaam', 'Teamtype', 'Teamleider', 'Leden', 'Basismagazijn', 'Notities'],
        [['Voorbeeldploeg', 'vast', 'Voorbeeldtechnieker A', 'Voorbeeldtechnieker A, Voorbeeldtechnieker B', '', 'Voorbeeldploeg']]
      );
    } else if (entityType === 'devices') {
      exportBelgianCsv(
        'optigrid_sjabloon_toestellen.csv',
        ['Merk', 'Model', 'Productcategorie', 'Unittype', 'Splittype', 'Vermogen_kW', 'Duur_min'],
        [['Voorbeeldmerk', 'Voorbeeldmodel', 'Airco', 'set', 'single-split', '3.5', 240]]
      );
    } else if (entityType === 'vehicles') {
      exportBelgianCsv(
        'optigrid_sjabloon_voertuigen.csv',
        ['Voertuignaam', 'Nummerplaat', 'Voertuigtype', 'Magazijn', 'Ladderrek', 'Laadvermogen_kg'],
        [['Voorbeeldbestelwagen', 'TEST-VEHICLE', 'Bestelwagen', '', 'ja', 1200]]
      );
    } else if (entityType === 'tools') {
      exportBelgianCsv(
        'optigrid_sjabloon_gereedschap.csv',
        ['Gereedschapsnaam', 'Categorie', 'Serienummer', 'Magazijn', 'Attest_vereist'],
        [['Vacuümpomp Testo', 'Koeltechniek', 'SN-4421', 'Bree', 'ja']]
      );
    } else {
      exportBelgianCsv(
        'optigrid_sjabloon_magazijnen.csv',
        ['Naam', 'Adres', 'Postcode', 'Gemeente', 'Openingsuren'],
        [['Hasselt', 'Industrieweg 8', '3500', 'Hasselt', '07:00 - 17:30']]
      );
    }
  };

  const readTextSmartEncoding = async (file: File): Promise<string> => {
    const buf = await file.arrayBuffer();
    const utf8 = new TextDecoder('utf-8').decode(buf);
    if (utf8.includes('\uFFFD')) {
      try {
        return new TextDecoder('windows-1252').decode(buf);
      } catch {
        return utf8;
      }
    }
    return utf8;
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setResultMsg(null);
    setFilename(file.name);
    const lower = file.name.toLowerCase();

    try {
      if (/\.(xlsx|xls|xlsm|xlsb|ods)$/i.test(lower)) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = reject;
          r.readAsDataURL(file);
        });
        const base64 = dataUrl.split(',')[1];
        await runServerParse({ fmt: 'excel', fname: file.name, base64 });
      } else if (lower.endsWith('.json')) {
        const txt = await readTextSmartEncoding(file);
        setPasteText(txt);
        await runServerParse({ fmt: 'json', fname: file.name, text: txt });
      } else {
        const txt = await readTextSmartEncoding(file);
        setPasteText(txt);
        // Use universal backend parser (supports leading title rows, multi-line cells, TSV, ;, ,, Markdown, HTML)
        // and fallback to local Papa Parse if needed
        try {
          await runServerParse({ fmt: 'csv', fname: file.name, text: txt });
        } catch {
          const res = Papa.parse<Record<string, any>>(txt, {
            header: true,
            skipEmptyLines: 'greedy',
            delimiter: delimiter || undefined,
            transformHeader: (h) => h.trim(),
          });
          const headers = res.meta.fields || (res.data[0] ? Object.keys(res.data[0]) : []);
          setDetectedDelimiter(res.meta.delimiter || delimiter);
          setFormat('csv');
          setParsed({ headers, rows: res.data, total_rows: res.data.length });
        }
      }
    } catch (err: any) {
      setResultMsg({ type: 'err', text: err.message || 'Bestand kon niet ingelezen worden.' });
    }
  };

  const handleParseManual = async (overrideText?: string) => {
    const raw = overrideText ?? pasteText;
    if (!raw.trim()) return;
    setResultMsg(null);
    const trimmed = raw.trim();
    const isJson = trimmed.startsWith('[') || trimmed.startsWith('{');
    try {
      await runServerParse({
        fmt: isJson ? 'json' : 'csv',
        fname: isJson ? 'geplakte_tabel.json' : 'geplakte_tabel.csv',
        text: raw,
      });
    } catch (err: any) {
      setResultMsg({ type: 'err', text: err.message || 'Geplakte tabel kon niet verwerkt worden.' });
    }
  };

  // Capture rich HTML/TSV tables pasted directly from Excel, Google Sheets, Notion or email
  const handleTextareaPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const html = e.clipboardData?.getData('text/html');
    const plain = e.clipboardData?.getData('text/plain');
    if (plain && (plain.includes('\t') || /<table/i.test(html || ''))) {
      const content = plain.includes('\t') ? plain : html || plain;
      e.preventDefault();
      setPasteText(content);
      handleParseManual(content);
    }
  };

  const handleApplyExtrasToAllUnmapped = () => {
    if (!parsed) return;
    setMapping((prev) => {
      const next = { ...prev };
      for (const h of parsed.headers) {
        if (!next[h]) next[h] = '__extra__';
      }
      return next;
    });
  };

  const handleAISuggestMapping = async () => {
    if (!parsed || parsed.headers.length === 0) return;
    setAiMappingBusy(true);
    setResultMsg(null);
    try {
      const res = await api.suggestImportMapping({
        company_id: companyId,
        entity_type: entityType,
        headers: parsed.headers,
        sample_rows: parsed.rows.slice(0, 3),
      });
      setMapping((prev) => ({ ...prev, ...res.mapping }));
    } catch (err: any) {
      setResultMsg({
        type: 'err',
        text: err.message || 'AI-kolomherkenning vereist een actieve Codex- of lokale modelconfiguratie op de server.',
      });
    } finally {
      setAiMappingBusy(false);
    }
  };

  // Required column check: for jobs, allow either customer_name OR installation_address OR reference_code OR description!
  const missingRequiredColumns = useMemo(() => {
    const mappedVals = Object.values(mapping);
    if (entityType === 'jobs') {
      const hasJobAnchor = ['customer_name', 'installation_address', 'reference_code', 'description'].some((f) =>
        mappedVals.includes(f)
      );
      return hasJobAnchor ? [] : ['Klantnaam (of Adres / Referentie)'];
    }
    if (entityType === 'devices') {
      const hasDeviceAnchor = mappedVals.includes('brand') || mappedVals.includes('model');
      return hasDeviceAnchor ? [] : ['Merk of Model'];
    }
    return (TARGET_FIELDS[entityType] || [])
      .filter((f) => f.required && !mappedVals.includes(f.value))
      .map((f) => f.label);
  }, [entityType, mapping]);

  // Per-row validation across mapped fields (supports multi-column merge + flexible Belgian formats)
  const validatedRows = useMemo(() => {
    if (!parsed) return [];
    const fieldSpecs = TARGET_FIELDS[entityType] || [];
    const numericTargets = new Set(fieldSpecs.filter((f) => f.numeric).map((f) => f.value));
    const durationTargets = new Set(fieldSpecs.filter((f) => f.duration).map((f) => f.value));

    const getMergedTargetValue = (row: Record<string, any>, targetField: string) => {
      const parts: string[] = [];
      for (const [col, tgt] of Object.entries(mapping)) {
        if (tgt === targetField) {
          const val = String(row[col] ?? '').trim();
          if (val) parts.push(val);
        }
      }
      return parts.join(' ');
    };

    return parsed.rows.map((row, index) => {
      const errors: string[] = [];
      const badCells = new Set<string>();

      if (entityType === 'jobs') {
        const anchorOk = ['customer_name', 'installation_address', 'reference_code', 'description'].some(
          (f) => getMergedTargetValue(row, f).length > 0
        );
        if (!anchorOk) {
          errors.push('Klant, adres of referentie ontbreekt');
          for (const [col, tgt] of Object.entries(mapping)) {
            if (tgt === 'customer_name') badCells.add(col);
          }
        }
      } else if (entityType === 'devices') {
        if (!getMergedTargetValue(row, 'brand') && !getMergedTargetValue(row, 'model')) {
          errors.push('Merk of model ontbreekt');
          for (const [col, tgt] of Object.entries(mapping)) {
            if (tgt === 'brand' || tgt === 'model') badCells.add(col);
          }
        }
      } else {
        for (const spec of fieldSpecs.filter((f) => f.required)) {
          if (!getMergedTargetValue(row, spec.value)) {
            errors.push(`Ontbrekend verplicht veld (${spec.label.replace(' *', '')})`);
            for (const [col, tgt] of Object.entries(mapping)) {
              if (tgt === spec.value) badCells.add(col);
            }
          }
        }
      }

      for (const [srcHeader, target] of Object.entries(mapping)) {
        if (!target) continue;
        const raw = String(row[srcHeader] ?? '').trim();
        if (!raw) continue;
        if (numericTargets.has(target) && !isValidFlexibleNumber(raw)) {
          errors.push(`Ongeldig getal bij ${srcHeader}: "${raw}"`);
          badCells.add(srcHeader);
        } else if (durationTargets.has(target) && !isValidDuration(raw)) {
          errors.push(`Ongeldige duur bij ${srcHeader}: "${raw}"`);
          badCells.add(srcHeader);
        }
      }

      return {
        index,
        row,
        errors,
        badCells,
        valid: errors.length === 0,
      };
    });
  }, [parsed, entityType, mapping]);

  const validRowCount = useMemo(() => validatedRows.filter((r) => r.valid).length, [validatedRows]);
  const invalidRowCount = useMemo(() => validatedRows.filter((r) => !r.valid).length, [validatedRows]);

  const displayedRows = useMemo(
    () => (onlyErrorsFilter ? validatedRows.filter((r) => !r.valid) : validatedRows),
    [validatedRows, onlyErrorsFilter]
  );

  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(displayedRows.length / pageSize));
  const pagedRows = displayedRows.slice(page * pageSize, (page + 1) * pageSize);

  const updateCellValue = (rowIndex: number, header: string, newVal: string) => {
    setParsed((prev) => {
      if (!prev) return prev;
      const nextRows = [...prev.rows];
      nextRows[rowIndex] = { ...nextRows[rowIndex], [header]: newVal };
      return { ...prev, rows: nextRows };
    });
  };

  const handleCommit = async (onlyValidRows = true) => {
    if (!parsed) return;
    const rowsToSend = onlyValidRows ? validatedRows.filter((r) => r.valid).map((r) => r.row) : parsed.rows;
    if (rowsToSend.length === 0) return;

    setCommitting(true);
    setResultMsg(null);
    try {
      const res = await api.commitImport({
        company_id: companyId,
        entity_type: entityType,
        filename,
        rows: rowsToSend,
        mapping,
        source_type: format === 'excel' ? 'excel_import' : format === 'json' ? 'json_import' : 'csv_import',
      });
      setResultMsg({
        type: 'ok',
        entityType,
        text: `Import voltooid: ${res.imported} toegevoegd, ${res.duplicates} dubbels overgeslagen, ${res.skipped} overgeslagen.`,
        warnings: res.warnings,
      });
      setParsed(null);
      await loadMeta();
      await onRefresh();
    } catch (err: any) {
      setResultMsg({ type: 'err', text: err.message || 'Import mislukt.' });
    } finally {
      setCommitting(false);
    }
  };

  const unmappedCount = useMemo(
    () => (parsed ? parsed.headers.filter((h) => !mapping[h]).length : 0),
    [parsed, mapping]
  );

  const pastePlaceholder =
    entityType === 'jobs'
      ? `Plak hier rechtstreeks cellen uit Excel / Google Sheets (Ctrl+V), CSV (; of ,), Markdown-tabel of JSON...\nVoorbeeld:\nReferentie\tKlantnaam\tAdres\tPostcode\tGemeente\tToestel\tDuur\nSAMPLE-001\tVoorbeeldklant\tVoorbeeldstraat 1\t\t\tVoorbeeldtoestel\t4u`
      : `Plak hier cellen rechtstreeks uit Excel / Google Sheets, CSV, TSV, Markdown of JSON...`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1220] dark:text-[#F0F5F9]">Importcentrum</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Universele tabel-importer: upload Excel (.xlsx/.xls/.ods), CSV, TSV of JSON, of plak cellen rechtstreeks uit uw werkblad.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadTemplate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C30] text-xs font-semibold text-[#0B1220] dark:text-[#F0F5F9] hover:border-[#36D9AE] transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-[#36D9AE]" />
          <span>Voorbeeld-CSV ({ENTITY_LABELS[entityType]})</span>
        </button>
      </div>

      {/* Step 1: Type + Upload / Paste */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-semibold mb-1.5">Doelentiteit</label>
            <select
              value={entityType}
              onChange={(e) => {
                const nextType = e.target.value as ImportEntityType;
                setEntityType(nextType);
                if (lastUploadRef.current) {
                  runServerParse({
                    fmt: lastUploadRef.current.format,
                    fname: lastUploadRef.current.filename,
                    base64: lastUploadRef.current.base64,
                    text: lastUploadRef.current.text,
                    targetEntity: nextType,
                  }).catch(() => {});
                } else {
                  setParsed(null);
                }
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2 font-semibold"
            >
              {Object.entries(ENTITY_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1.5">Scheidingsteken</label>
            <select
              value={delimiter}
              onChange={(e) => setDelimiter(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
            >
              <option value="">Automatisch (Tab, ; , | of HTML)</option>
              <option value=";">Puntkomma (;) — Belgisch standaard</option>
              <option value=",">Komma (,)</option>
              <option value={'\t'}>Tab (Excel / Google Sheets plakken)</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1.5">Opgeslagen profiel toepassen</label>
            <select
              onChange={(e) => {
                const prof = profiles.find((p) => p.id === e.target.value);
                if (prof) {
                  setEntityType(prof.entity_type);
                  setMapping(prof.mapping);
                }
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
            >
              <option value="">— Kies profiel —</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({ENTITY_LABELS[p.entity_type] || p.entity_type})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center cursor-pointer hover:border-[#36D9AE] bg-slate-50/50 dark:bg-[#0B1220]">
            <Upload className="w-6 h-6 text-[#36D9AE] mb-2" />
            <span className="text-sm font-semibold text-[#0B1220] dark:text-[#F0F5F9]">
              Upload Excel (.xlsx/.xls/.ods), CSV, TSV of JSON
            </span>
            <span className="text-xs text-slate-400 mt-1">
              Herkent automatisch werkbladen, titelrijen boven de tabel, UTF-8 / Windows-1252 en datums
            </span>
            <input
              type="file"
              accept=".csv,.tsv,.xlsx,.xls,.xlsm,.xlsb,.ods,.json,.txt"
              className="hidden"
              onChange={(e) => handleFileUpload(e.target.files?.[0])}
            />
          </label>

          <div className="space-y-2">
            <textarea
              rows={4}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              onPaste={handleTextareaPaste}
              placeholder={pastePlaceholder}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] p-3 text-xs font-mono"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => handleParseManual()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#17283E] text-[#36D9AE] text-xs font-semibold"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Tabel analyseren & kolommen herkennen</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {resultMsg && (
        <div
          className={`rounded-xl border p-4 text-xs space-y-2.5 ${
            resultMsg.type === 'ok'
              ? 'border-emerald-200 dark:border-[#36D9AE]/40 bg-emerald-50/70 dark:bg-[#36D9AE]/10 text-emerald-900 dark:text-[#F0F5F9]'
              : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold">
              {resultMsg.type === 'ok' ? <CheckCircle2 className="w-4 h-4 text-[#36D9AE]" /> : <AlertTriangle className="w-4 h-4" />}
              <span>{resultMsg.text}</span>
            </div>
            {resultMsg.type === 'ok' && resultMsg.entityType === 'jobs' && (
              <div className="flex items-center gap-2">
                {onNavigateJobs && (
                  <button
                    type="button"
                    onClick={onNavigateJobs}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C30] font-semibold"
                  >
                    <span>Bekijk opdrachten</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
                {onStartPlanning && (
                  <button
                    type="button"
                    onClick={onStartPlanning}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#36D9AE] text-[#0B1220] font-bold"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Start intelligente planning</span>
                  </button>
                )}
              </div>
            )}
          </div>
          {resultMsg.warnings && resultMsg.warnings.length > 0 && (
            <ul className="list-disc pl-5 text-[11px] opacity-85">
              {resultMsg.warnings.slice(0, 8).map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Step 2: Sheet / Header Row / Column Mapping / Editable Preview */}
      {parsed && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#0B1220] dark:text-[#F0F5F9]">
                Kolomkoppeling & voorvertoning ({parsed.total_rows} rijen · {parsed.headers.length} kolommen)
              </h2>
              <p className="text-xs text-slate-500">
                Bestand: {filename}
                {detectedDelimiter ? ` · Formaat: ${delimiterDisplay(detectedDelimiter)}` : ''}
                {typeof parsed.detected_header_row === 'number' ? ` · Koprij: rij ${parsed.detected_header_row + 1}` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {unmappedCount > 0 && (
                <button
                  type="button"
                  onClick={handleApplyExtrasToAllUnmapped}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-[#36D9AE]"
                >
                  <PlusCircle className="w-3.5 h-3.5 text-[#36D9AE]" />
                  <span>{unmappedCount} extra kolom(men) → notities</span>
                </button>
              )}
              <button
                type="button"
                disabled={aiMappingBusy}
                onClick={handleAISuggestMapping}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#17283E] text-[#36D9AE] text-xs font-semibold disabled:opacity-50"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>{aiMappingBusy ? 'Codex analyseert...' : 'AI-kolomherkenning'}</span>
              </button>
              <input
                type="text"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                placeholder="Profielnaam..."
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-2.5 py-1.5 text-xs w-32"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!profileName.trim()) return;
                  await api.saveImportProfile({
                    company_id: companyId,
                    name: profileName.trim(),
                    entity_type: entityType,
                    mapping,
                    delimiter: delimiter || ';',
                  });
                  setProfileName('');
                  await loadMeta();
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Bewaren</span>
              </button>
            </div>
          </div>

          {/* Sheet & Header Row Selector when multi-sheet Excel or leading title rows exist */}
          {((parsed.sheet_names && parsed.sheet_names.length > 1) ||
            (parsed.raw_preview_rows && parsed.raw_preview_rows.length > 1 && lastUploadRef.current)) && (
            <div className="flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1220] px-4 py-2.5 text-xs">
              {parsed.sheet_names && parsed.sheet_names.length > 1 && lastUploadRef.current && (
                <div className="flex items-center gap-2">
                  <Layers className="w-3.5 h-3.5 text-[#36D9AE]" />
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Werkblad:</span>
                  <select
                    value={parsed.selected_sheet || parsed.sheet_names[0]}
                    onChange={(e) => {
                      const u = lastUploadRef.current;
                      if (u) {
                        runServerParse({
                          fmt: u.format,
                          fname: u.filename,
                          base64: u.base64,
                          text: u.text,
                          sheetName: e.target.value,
                        }).catch(() => {});
                      }
                    }}
                    className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C30] px-2 py-1 font-semibold"
                  >
                    {parsed.sheet_names.map((sn) => (
                      <option key={sn} value={sn}>
                        {sn}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {parsed.raw_preview_rows && parsed.raw_preview_rows.length > 1 && lastUploadRef.current && (
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Kolomnamen staan op:</span>
                  <select
                    value={parsed.detected_header_row ?? 0}
                    onChange={(e) => {
                      const u = lastUploadRef.current;
                      if (u) {
                        runServerParse({
                          fmt: u.format,
                          fname: u.filename,
                          base64: u.base64,
                          text: u.text,
                          sheetName: parsed.selected_sheet || undefined,
                          headerRowIndex: Number(e.target.value),
                        }).catch(() => {});
                      }
                    }}
                    className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C30] px-2 py-1"
                  >
                    {parsed.raw_preview_rows.slice(0, 10).map((r, rIdx) => (
                      <option key={rIdx} value={rIdx}>
                        Rij {rIdx + 1}: {r.filter(Boolean).slice(0, 4).join(' · ') || '(lege rij)'}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {missingRequiredColumns.length > 0 && (
            <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Koppel minstens één herkenningskolom: <strong>{missingRequiredColumns.join(', ')}</strong>
              </span>
            </div>
          )}

          {/* Mapping Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {parsed.headers.map((h) => {
              const sampleVal = String(parsed.rows.find((r) => String(r[h] ?? '').trim())?.[h] ?? '').slice(0, 40);
              return (
                <div
                  key={h}
                  className={`rounded-lg border p-2.5 bg-slate-50/50 dark:bg-[#0B1220] ${
                    mapping[h] && mapping[h] !== '__extra__'
                      ? 'border-[#36D9AE]/50'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 truncate" title={h}>
                      {h}
                    </span>
                    {sampleVal && (
                      <span className="text-[10px] text-slate-400 truncate max-w-[120px]" title={sampleVal}>
                        bv. {sampleVal}
                      </span>
                    )}
                  </div>
                  <select
                    value={mapping[h] || ''}
                    onChange={(e) => setMapping((prev) => ({ ...prev, [h]: e.target.value }))}
                    className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C30] px-2 py-1 text-xs"
                  >
                    {(TARGET_FIELDS[entityType] || []).map((tf) => (
                      <option key={tf.value || '_ignore'} value={tf.value}>
                        {tf.label}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>

          {/* Row Validation Summary Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B1220] px-4 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-[#36D9AE]">
                <CheckCircle2 className="w-4 h-4" />
                {validRowCount} geldige rij(en)
              </span>
              <span
                className={`inline-flex items-center gap-1.5 font-semibold ${
                  invalidRowCount > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-slate-400'
                }`}
              >
                <AlertTriangle className="w-4 h-4" />
                {invalidRowCount} rij(en) met opmerkingen (klik op een cel om rechtstreeks te corrigeren)
              </span>
            </div>
            <div className="flex items-center gap-2">
              {invalidRowCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setOnlyErrorsFilter((v) => !v);
                    setPage(0);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors ${
                    onlyErrorsFilter
                      ? 'border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Filter className="w-3 h-3" />
                  <span>{onlyErrorsFilter ? 'Toon alle rijen' : `Alleen foutieve rijen (${invalidRowCount})`}</span>
                </button>
              )}
              {totalPages > 1 && (
                <div className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                  <button
                    type="button"
                    disabled={page === 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    className="p-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3 h-3" />
                  </button>
                  <span className="px-1.5 font-mono">
                    {page + 1} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages - 1}
                    onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                    className="p-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                  >
                    <ChevronRight className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Preview Table with Inline Editing & Cell Highlighting */}
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#0E1728] border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 px-3 font-semibold text-slate-500 w-10">#</th>
                  {parsed.headers.map((h) => (
                    <th key={h} className="py-2 px-3 font-semibold text-slate-500 whitespace-nowrap">
                      {h} {mapping[h] ? <span className="text-[#36D9AE]">→ {mapping[h]}</span> : ''}
                    </th>
                  ))}
                  <th className="py-2 px-3 font-semibold text-slate-500">Validatie</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedRows.map((item) => (
                  <tr key={item.index} className={!item.valid ? 'bg-amber-50/40 dark:bg-amber-950/15' : undefined}>
                    <td className="py-2 px-3 font-mono text-slate-400">{item.index + 1}</td>
                    {parsed.headers.map((h) => {
                      const bad = item.badCells.has(h);
                      const isEditing = editingCell?.rowIdx === item.index && editingCell?.col === h;
                      const val = String(item.row[h] ?? '');
                      return (
                        <td
                          key={h}
                          onClick={() => !isEditing && setEditingCell({ rowIdx: item.index, col: h })}
                          title="Klik om cel aan te passen"
                          className={`py-1.5 px-2.5 max-w-[200px] cursor-text ${
                            bad ? 'bg-rose-100/80 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 font-semibold' : ''
                          }`}
                        >
                          {isEditing ? (
                            <input
                              autoFocus
                              value={val}
                              onChange={(e) => updateCellValue(item.index, h, e.target.value)}
                              onBlur={() => setEditingCell(null)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === 'Escape') setEditingCell(null);
                              }}
                              className="w-full min-w-[100px] rounded border border-[#36D9AE] bg-white dark:bg-[#0B1220] px-1.5 py-0.5 text-xs"
                            />
                          ) : (
                            <div className="truncate">{val || (bad ? '— ontbreekt —' : '')}</div>
                          )}
                        </td>
                      );
                    })}
                    <td className="py-2 px-3 whitespace-nowrap">
                      {item.valid ? (
                        <span className="text-emerald-700 dark:text-[#36D9AE] font-semibold">Geldig</span>
                      ) : (
                        <span className="text-rose-700 dark:text-rose-300 font-semibold">{item.errors.join(' · ')}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setParsed(null)}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
            >
              Annuleren
            </button>
            <button
              type="button"
              disabled={committing || missingRequiredColumns.length > 0 || validRowCount === 0}
              onClick={() => handleCommit(true)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#36D9AE] hover:bg-[#2cc49b] disabled:opacity-50 text-[#0B1220] text-xs font-bold"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>{committing ? 'Importeren...' : `${validRowCount} geldige rij(en) definitief importeren`}</span>
            </button>
          </div>
        </div>
      )}

      {/* Persistent Import History */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 font-display text-sm font-bold">
          <History className="w-4 h-4 text-[#36D9AE]" />
          <span>Importhistoriek</span>
        </div>
        {history.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">Nog geen imports uitgevoerd in deze werkruimte.</div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1728] text-slate-500">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Datum</th>
                <th className="py-2.5 px-4 font-semibold">Bestand</th>
                <th className="py-2.5 px-4 font-semibold">Entiteit</th>
                <th className="py-2.5 px-4 font-semibold text-right">Geïmporteerd</th>
                <th className="py-2.5 px-4 font-semibold text-right">Dubbels</th>
                <th className="py-2.5 px-4 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="py-2.5 px-4 font-mono text-slate-500">{formatDateTimeBE(h.created_at)}</td>
                  <td className="py-2.5 px-4 font-semibold">{h.filename}</td>
                  <td className="py-2.5 px-4">{ENTITY_LABELS[h.entity_type as ImportEntityType] || h.entity_type}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {h.imported_rows} / {h.total_rows}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{h.duplicate_rows}</td>
                  <td className="py-2.5 px-4">{h.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
