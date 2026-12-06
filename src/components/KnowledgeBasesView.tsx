import {
  Download,
  Edit3,
  FileText,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import { TabulatorGrid } from './TabulatorGrid';
import {
  exportBelgianCsv,
  formatDateTimeBE,
  SOURCE_LABELS,
  VALIDATION_LABELS,
} from '../lib/format';
import type {
  Device,
  KnowledgeItem,
  Team,
  Technician,
  ToolItem,
  ValidationStatus,
  Vehicle,
  Warehouse,
} from '../types';

export type KnowledgeSection =
  | 'techniekers'
  | 'teams'
  | 'toestellen'
  | 'magazijnen'
  | 'voertuigen'
  | 'gereedschappen'
  | 'technische-kennis';

interface KnowledgeBasesViewProps {
  section: KnowledgeSection;
  companyId: string;
  technicians: Technician[];
  teams: Team[];
  devices: Device[];
  warehouses: Warehouse[];
  vehicles: Vehicle[];
  tools: ToolItem[];
  knowledge: KnowledgeItem[];
  onRefresh: () => Promise<void>;
  onGoToImport: () => void;
  openCreateTrigger?: boolean;
  onConsumeCreateTrigger?: () => void;
}

type TriBool = 'onbekend' | 'ja' | 'nee';

function toTriBool(v: boolean | null | undefined): TriBool {
  if (v === true) return 'ja';
  if (v === false) return 'nee';
  return 'onbekend';
}

function fromTriBool(v: TriBool): boolean | null {
  if (v === 'ja') return true;
  if (v === 'nee') return false;
  return null;
}

const MULTISPLIT_SKILL_OPTIONS = [
  'Multi-split montage',
  'Multi-split montage tot 2 binnenunits',
  'Multi-split montage tot 3 binnenunits',
  'Multi-split montage tot 4 binnenunits',
  'Multi-split montage tot 5 binnenunits',
  'Multi-split montage tot 6 binnenunits',
  'Multi-split montage tot 7 binnenunits',
  'Multi-split inbedrijfstelling',
  'Multi-split vacumeren en druk-/lektest',
] as const;

const TECHNICIAN_CALENDAR_COLORS = [
  '#22C55E',
  '#3B82F6',
  '#F59E0B',
  '#A855F7',
  '#EF4444',
  '#06B6D4',
  '#F97316',
  '#14B8A6',
  '#EC4899',
  '#84CC16',
  '#6366F1',
  '#64748B',
] as const;

type TechnicianWithCalendarColor = Technician & { calendar_color?: string };

function technicianCalendarColor(technician: Technician, fallbackIndex: number): string {
  const color = (technician as TechnicianWithCalendarColor).calendar_color;
  const normalizedIndex = ((fallbackIndex % TECHNICIAN_CALENDAR_COLORS.length) + TECHNICIAN_CALENDAR_COLORS.length) % TECHNICIAN_CALENDAR_COLORS.length;
  return color && /^#[0-9A-F]{6}$/i.test(color) ? color : TECHNICIAN_CALENDAR_COLORS[normalizedIndex];
}

function nextTechnicianCalendarColor(technicians: Technician[]): string {
  return TECHNICIAN_CALENDAR_COLORS[technicians.length % TECHNICIAN_CALENDAR_COLORS.length];
}

export const KnowledgeBasesView: React.FC<KnowledgeBasesViewProps> = ({
  section,
  companyId,
  technicians,
  teams,
  devices,
  warehouses,
  vehicles,
  tools,
  knowledge,
  onRefresh,
  onGoToImport,
  openCreateTrigger,
  onConsumeCreateTrigger,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'alle' | ValidationStatus>('alle');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Technician form state (<1 min entry + full fields)
  const [tName, setTName] = useState('');
  const [tCalendarColor, setTCalendarColor] = useState<string>(TECHNICIAN_CALENDAR_COLORS[0]);
  const [tType, setTType] = useState<'werknemer' | 'onderaannemer'>('werknemer');
  const [tMainWh, setTMainWh] = useState('');
  const [tAltWhs, setTAltWhs] = useState<string[]>([]);
  const [tStartLoc, setTStartLoc] = useState('');
  const [tAvailNotes, setTAvailNotes] = useState('Standaard ma-vr');
  const [tSkills, setTSkills] = useState('');
  const [tMultisplitSkills, setTMultisplitSkills] = useState<string[]>([]);
  const [tBrands, setTBrands] = useState('');
  const [tInstallTypes, setTInstallTypes] = useState('');
  const [tLicense, setTLicense] = useState<TriBool>('onbekend');
  const [tIndep, setTIndep] = useState<TriBool>('onbekend');
  const [tHeight, setTHeight] = useState<TriBool>('onbekend');
  const [tHelper, setTHelper] = useState<TriBool>('onbekend');
  const [tLead, setTLead] = useState<TriBool>('onbekend');
  const [tDynamic, setTDynamic] = useState<TriBool>('ja');
  const [tCap, setTCap] = useState('8');
  const [tExp, setTExp] = useState('');
  const [tRestrictions, setTRestrictions] = useState('');
  const [tNotes, setTNotes] = useState('');
  const [tValidation, setTValidation] = useState<ValidationStatus>('gevalideerd');

  // Team form state
  const [tmName, setTmName] = useState('');
  const [tmType, setTmType] = useState<'vast' | 'dynamisch'>('vast');
  const [tmMembers, setTmMembers] = useState<string[]>([]);
  const [tmLead, setTmLead] = useState('');
  const [tmWh, setTmWh] = useState('');
  const [tmNotes, setTmNotes] = useState('');

  // Device form state
  const [dBrand, setDBrand] = useState('');
  const [dModel, setDModel] = useState('');
  const [dCat, setDCat] = useState('Airco');
  const [dUnitType, setDUnitType] = useState<'binnenunit' | 'buitenunit' | 'set'>('binnenunit');
  const [dSplitType, setDSplitType] = useState<'single-split' | 'multi-split' | 'onbekend'>('single-split');
  const [dKw, setDKw] = useState('');
  const [dDims, setDDims] = useState('');
  const [dWeight, setDWeight] = useState('');
  const [dCompat, setDCompat] = useState('');
  const [dReqs, setDReqs] = useState('');
  const [dSkills, setDSkills] = useState('');
  const [dComplexity, setDComplexity] = useState<'laag' | 'gemiddeld' | 'hoog' | 'onbekend'>('gemiddeld');
  const [dDuration, setDDuration] = useState('');
  const [extractingDoc, setExtractingDoc] = useState(false);
  const [extractMsg, setExtractMsg] = useState<string | null>(null);

  // Warehouse form state
  const [wName, setWName] = useState('');
  const [wAddress, setWAddress] = useState('');
  const [wPostal, setWPostal] = useState('');
  const [wCity, setWCity] = useState('');
  const [wHours, setWHours] = useState('07:00 - 17:30');
  const [wMaterials, setWMaterials] = useState('');
  const [wNotes, setWNotes] = useState('');

  // Vehicle form state
  const [vName, setVName] = useState('');
  const [vPlate, setVPlate] = useState('');
  const [vType, setVType] = useState('Bestelwagen');
  const [vWh, setVWh] = useState('');
  const [vTech, setVTech] = useState('');
  const [vLadder, setVLadder] = useState(true);

  // Tool form state
  const [tlName, setTlName] = useState('');
  const [tlCat, setTlCat] = useState('Koeltechniek');
  const [tlSerial, setTlSerial] = useState('');
  const [tlWh, setTlWh] = useState('');
  const [tlCert, setTlCert] = useState(false);

  // Knowledge form state
  const [kTitle, setKTitle] = useState('');
  const [kScope, setKScope] = useState<'opdracht' | 'toestelmodel' | 'installatietype' | 'bedrijf'>('bedrijf');
  const [kCategory, setKCategory] = useState('Installatieduur');
  const [kAnswer, setKAnswer] = useState('');
  const [kStatus, setKStatus] = useState<'actief' | 'verouderd' | 'gearchiveerd'>('actief');

  useEffect(() => {
    setSearch('');
    setStatusFilter('alle');
    setShowModal(false);
    setEditingId(null);
  }, [section]);

  useEffect(() => {
    if (openCreateTrigger) {
      openNewForm();
      onConsumeCreateTrigger?.();
    }
  }, [openCreateTrigger]);

  const openNewForm = () => {
    setEditingId(null);
    setExtractMsg(null);
    if (section === 'techniekers') {
      setTName('');
      setTCalendarColor(nextTechnicianCalendarColor(technicians));
      setTType('werknemer');
      setTMainWh(warehouses[0]?.id || '');
      setTAltWhs([]);
      setTStartLoc('');
      setTAvailNotes('Standaard ma-vr');
      setTSkills('');
      setTMultisplitSkills([]);
      setTBrands('');
      setTInstallTypes('');
      setTLicense('ja');
      setTIndep('onbekend');
      setTHeight('onbekend');
      setTHelper('onbekend');
      setTLead('onbekend');
      setTDynamic('ja');
      setTCap('8');
      setTExp('');
      setTRestrictions('');
      setTNotes('');
      setTValidation('gevalideerd');
    } else if (section === 'teams') {
      setTmName('');
      setTmType('vast');
      setTmMembers([]);
      setTmLead('');
      setTmWh(warehouses[0]?.id || '');
      setTmNotes('');
    } else if (section === 'toestellen') {
      setDBrand('');
      setDModel('');
      setDCat('Airco');
      setDUnitType('binnenunit');
      setDSplitType('single-split');
      setDKw('');
      setDDims('');
      setDWeight('');
      setDCompat('');
      setDReqs('');
      setDSkills('');
      setDComplexity('gemiddeld');
      setDDuration('');
    } else if (section === 'magazijnen') {
      setWName('');
      setWAddress('');
      setWPostal('');
      setWCity('');
      setWHours('07:00 - 17:30');
      setWMaterials('');
      setWNotes('');
    } else if (section === 'voertuigen') {
      setVName('');
      setVPlate('');
      setVType('Bestelwagen');
      setVWh(warehouses[0]?.id || '');
      setVTech('');
      setVLadder(true);
    } else if (section === 'gereedschappen') {
      setTlName('');
      setTlCat('Koeltechniek');
      setTlSerial('');
      setTlWh(warehouses[0]?.id || '');
      setTlCert(false);
    } else if (section === 'technische-kennis') {
      setKTitle('');
      setKScope('bedrijf');
      setKCategory('Installatieduur');
      setKAnswer('');
      setKStatus('actief');
    }
    setShowModal(true);
  };

  const openEditTech = (t: Technician) => {
    setEditingId(t.id);
    setTName(t.name);
    setTCalendarColor(technicianCalendarColor(t, technicians.findIndex((technician) => technician.id === t.id)));
    setTType(t.employment_type);
    setTMainWh(t.main_warehouse_id || '');
    setTAltWhs(t.alternative_warehouse_ids || []);
    setTStartLoc(t.start_location);
    setTAvailNotes(t.availability_notes);
    setTSkills(t.skills.join(', '));
    setTMultisplitSkills(t.skills.filter((skill) => MULTISPLIT_SKILL_OPTIONS.includes(skill as (typeof MULTISPLIT_SKILL_OPTIONS)[number])));
    setTBrands(t.supported_brands.join(', '));
    setTInstallTypes(t.supported_install_types.join(', '));
    setTLicense(toTriBool(t.has_driving_license));
    setTIndep(toTriBool(t.can_work_independently));
    setTHeight(toTriBool(t.can_work_at_height));
    setTHelper(toTriBool(t.can_act_as_helper));
    setTLead(toTriBool(t.can_lead_team));
    setTDynamic(toTriBool(t.can_join_dynamic_teams));
    setTCap(t.daily_capacity_hours !== null ? String(t.daily_capacity_hours) : '');
    setTExp(t.experience_years !== null ? String(t.experience_years) : '');
    setTRestrictions(t.operational_restrictions);
    setTNotes(t.notes);
    setTValidation(t.validation_status);
    setShowModal(true);
  };

  const handleExtractDeviceDoc = async (file: File | undefined) => {
    if (!file) return;
    setExtractingDoc(true);
    setExtractMsg(null);
    try {
      const isText = file.type.startsWith('text/') || /\.(txt|csv|md|json)$/i.test(file.name);
      let textContent: string | undefined;
      let base64Data: string | undefined;

      if (isText) {
        textContent = await file.text();
      } else {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = reject;
          r.readAsDataURL(file);
        });
        base64Data = dataUrl.split(',')[1];
      }

      const res = await api.extractDeviceSpecs({
        company_id: companyId,
        filename: file.name,
        mime_type: file.type || 'application/pdf',
        text_content: textContent,
        base64_data: base64Data,
      });
      const ex = res.extracted;
      if (ex.brand) setDBrand(ex.brand);
      if (ex.model) setDModel(ex.model);
      if (ex.product_category) setDCat(ex.product_category);
      if (['binnenunit', 'buitenunit', 'set'].includes(ex.unit_type)) setDUnitType(ex.unit_type);
      if (['single-split', 'multi-split', 'onbekend'].includes(ex.split_type)) setDSplitType(ex.split_type);
      if (ex.capacity_kw) setDKw(String(ex.capacity_kw));
      if (ex.dimensions) setDDims(ex.dimensions);
      if (ex.weight_kg) setDWeight(String(ex.weight_kg));
      if (Array.isArray(ex.compatible_devices)) setDCompat(ex.compatible_devices.join(', '));
      if (Array.isArray(ex.installation_requirements)) setDReqs(ex.installation_requirements.join(', '));
      if (Array.isArray(ex.required_skills)) setDSkills(ex.required_skills.join(', '));
      if (['laag', 'gemiddeld', 'hoog', 'onbekend'].includes(ex.installation_complexity)) {
        setDComplexity(ex.installation_complexity);
      }
      setExtractMsg(
        `Geëxtraheerd uit ${file.name} (${res.cached ? 'via cache' : 'via Codex CLI / lokaal model'}): ${ex.summary || 'controleer de velden en sla op.'}`
      );
    } catch (err: any) {
      setExtractMsg(`Extractie mislukt: ${err.message}`);
    } finally {
      setExtractingDoc(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const splitList = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
      if (section === 'techniekers') {
        const payload = {
          company_id: companyId,
          name: tName,
          calendar_color: tCalendarColor,
          employment_type: tType,
          main_warehouse_id: tMainWh || null,
          alternative_warehouse_ids: tAltWhs,
          start_location: tStartLoc,
          availability_notes: tAvailNotes,
          skills: splitList(tSkills),
          supported_brands: splitList(tBrands),
          supported_install_types: splitList(tInstallTypes),
          has_driving_license: fromTriBool(tLicense),
          can_work_independently: fromTriBool(tIndep),
          can_work_at_height: fromTriBool(tHeight),
          can_act_as_helper: fromTriBool(tHelper),
          can_lead_team: fromTriBool(tLead),
          can_join_dynamic_teams: fromTriBool(tDynamic),
          daily_capacity_hours: tCap ? Number(tCap) : null,
          experience_years: tExp ? Number(tExp) : null,
          operational_restrictions: tRestrictions,
          notes: tNotes,
          validation_status: tValidation,
        };
        if (editingId) await api.updateTechnician(editingId, payload);
        else await api.createTechnician(payload);
      } else if (section === 'teams') {
        const payload = {
          company_id: companyId,
          name: tmName,
          team_type: tmType,
          member_ids: tmMembers,
          lead_technician_id: tmLead || null,
          base_warehouse_id: tmWh || null,
          notes: tmNotes,
        };
        if (editingId) await api.updateTeam(editingId, payload);
        else await api.createTeam(payload);
      } else if (section === 'toestellen') {
        const payload = {
          company_id: companyId,
          brand: dBrand,
          model: dModel,
          product_category: dCat,
          unit_type: dUnitType,
          split_type: dSplitType,
          capacity_kw: dKw ? Number(dKw) : null,
          dimensions: dDims,
          weight_kg: dWeight ? Number(dWeight) : null,
          compatible_devices: splitList(dCompat),
          installation_requirements: splitList(dReqs),
          required_skills: splitList(dSkills),
          installation_complexity: dComplexity,
          historical_duration_minutes: dDuration ? Number(dDuration) : null,
        };
        if (editingId) await api.updateDevice(editingId, payload);
        else await api.createDevice(payload);
      } else if (section === 'magazijnen') {
        const payload = {
          company_id: companyId,
          name: wName,
          address: wAddress,
          postal_code: wPostal,
          city: wCity,
          opening_hours: wHours,
          available_materials: splitList(wMaterials),
          logistics_notes: wNotes,
        };
        if (editingId) await api.updateWarehouse(editingId, payload);
        else await api.createWarehouse(payload);
      } else if (section === 'voertuigen') {
        const payload = {
          company_id: companyId,
          name: vName,
          license_plate: vPlate,
          vehicle_type: vType,
          home_warehouse_id: vWh || null,
          assigned_technician_id: vTech || null,
          has_ladder_rack: vLadder,
        };
        if (editingId) await api.updateVehicle(editingId, payload);
        else await api.createVehicle(payload);
      } else if (section === 'gereedschappen') {
        const payload = {
          company_id: companyId,
          name: tlName,
          category: tlCat,
          serial_number: tlSerial,
          warehouse_id: tlWh || null,
          requires_certification: tlCert,
        };
        if (editingId) await api.updateTool(editingId, payload);
        else await api.createTool(payload);
      } else if (section === 'technische-kennis') {
        const payload = {
          company_id: companyId,
          title: kTitle,
          scope: kScope,
          category: kCategory,
          answer_text: kAnswer,
          status: kStatus,
        };
        if (editingId) await api.updateKnowledge(editingId, payload);
        else await api.createKnowledge(payload);
      }

      setShowModal(false);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const sectionMeta: Record<KnowledgeSection, { title: string; subtitle: string; cta: string }> = {
    techniekers: {
      title: 'Techniekers',
      subtitle: 'Profielen, competenties, certificeringen, magazijnkoppeling en beschikbaarheid.',
      cta: 'Nieuwe technieker',
    },
    teams: {
      title: 'Teams',
      subtitle: 'Vaste en dynamische ploegen met controle op dubbele boekingen.',
      cta: 'Nieuw team',
    },
    toestellen: {
      title: 'Toestellen',
      subtitle: 'HVAC-toesteldatabank met automatische extractie uit technische fiches.',
      cta: 'Toestel toevoegen',
    },
    magazijnen: {
      title: 'Magazijnen',
      subtitle: 'Configureerbare bedrijfsvestigingen, voorraden en logistieke knooppunten.',
      cta: 'Nieuw magazijn',
    },
    voertuigen: {
      title: 'Voertuigen',
      subtitle: 'Bedrijfsvoertuigen, laadvermogen en koppeling aan techniekers.',
      cta: 'Nieuw voertuig',
    },
    gereedschappen: {
      title: 'Gereedschappen',
      subtitle: 'Specifiek materieel, keuringen en beschikbaarheid per magazijn.',
      cta: 'Nieuw gereedschap',
    },
    'technische-kennis': {
      title: 'Technische kennis',
      subtitle: 'Gevalideerde expertantwoorden en leerregels — bewerkbaar en archiveerbaar.',
      cta: 'Kennisregel toevoegen',
    },
  };

  const meta = sectionMeta[section];

  const handleExportCsv = () => {
    if (section === 'techniekers') {
      exportBelgianCsv(
        'optigrid_techniekers.csv',
        ['Naam', 'Statuut', 'Magazijn', 'Startlocatie', 'Competenties', 'Merken', 'Dagcapaciteit_u', 'Status'],
        technicians.map((t) => [
          t.name,
          t.employment_type,
          warehouses.find((w) => w.id === t.main_warehouse_id)?.name || '',
          t.start_location,
          t.skills.join(', '),
          t.supported_brands.join(', '),
          t.daily_capacity_hours,
          VALIDATION_LABELS[t.validation_status],
        ])
      );
    } else if (section === 'toestellen') {
      exportBelgianCsv(
        'optigrid_toestellen.csv',
        ['Merk', 'Model', 'Categorie', 'Type', 'Split', 'Vermogen_kW', 'Afmetingen', 'Gewicht_kg', 'Compatibele_toestellen', 'Installatievereisten', 'Vereiste_competenties', 'Duur_min', 'Complexiteit'],
        devices.map((d) => [d.brand, d.model, d.product_category, d.unit_type, d.split_type, d.capacity_kw, d.dimensions, d.weight_kg, d.compatible_devices.join(', '), d.installation_requirements.join(', '), d.required_skills.join(', '), d.historical_duration_minutes, d.installation_complexity])
      );
    } else if (section === 'magazijnen') {
      exportBelgianCsv(
        'optigrid_magazijnen.csv',
        ['Naam', 'Adres', 'Postcode', 'Gemeente', 'Openingsuren'],
        warehouses.map((w) => [w.name, w.address, w.postal_code, w.city, w.opening_hours])
      );
    }
  };

  const q = search.trim().toLowerCase();

  const filteredTechs = useMemo(
    () =>
      technicians.filter((t) => {
        if (statusFilter !== 'alle' && t.validation_status !== statusFilter) return false;
        if (!q) return true;
        return `${t.name} ${t.start_location} ${t.skills.join(' ')} ${t.supported_brands.join(' ')}`.toLowerCase().includes(q);
      }),
    [technicians, statusFilter, q]
  );

  const filteredDevices = useMemo(
    () =>
      devices.filter((d) => {
        if (statusFilter !== 'alle' && d.validation_status !== statusFilter) return false;
        if (!q) return true;
        return `${d.brand} ${d.model} ${d.product_category} ${d.required_skills.join(' ')}`.toLowerCase().includes(q);
      }),
    [devices, statusFilter, q]
  );

  const filteredVehicles = useMemo(
    () =>
      vehicles.filter((v) => {
        if (!q) return true;
        return `${v.name} ${v.license_plate} ${v.vehicle_type}`.toLowerCase().includes(q);
      }),
    [vehicles, q]
  );

  const filteredTools = useMemo(
    () =>
      tools.filter((tl) => {
        if (!q) return true;
        return `${tl.name} ${tl.category} ${tl.serial_number}`.toLowerCase().includes(q);
      }),
    [tools, q]
  );

  const callbacksRef = useRef({
    openEditTech,
    openEditDevice: (d: Device) => {
      setEditingId(d.id);
      setDBrand(d.brand);
      setDModel(d.model);
      setDCat(d.product_category);
      setDUnitType(d.unit_type);
      setDSplitType(d.split_type);
      setDKw(d.capacity_kw ? String(d.capacity_kw) : '');
      setDDims(d.dimensions);
      setDWeight(d.weight_kg ? String(d.weight_kg) : '');
      setDCompat(d.compatible_devices.join(', '));
      setDReqs(d.installation_requirements.join(', '));
      setDSkills(d.required_skills.join(', '));
      setDComplexity(d.installation_complexity);
      setDDuration(d.historical_duration_minutes ? String(d.historical_duration_minutes) : '');
      setShowModal(true);
    },
    archiveTechnician: async (id: string) => {
      await api.updateTechnician(id, { archived: true });
      await onRefresh();
    },
    archiveDevice: async (id: string) => {
      await api.updateDevice(id, { archived: true });
      await onRefresh();
    },
    archiveVehicle: async (id: string) => {
      await api.updateVehicle(id, { archived: true });
      await onRefresh();
    },
    archiveTool: async (id: string) => {
      await api.updateTool(id, { archived: true });
      await onRefresh();
    },
  });
  callbacksRef.current = {
    openEditTech,
    openEditDevice: (d: Device) => {
      setEditingId(d.id);
      setDBrand(d.brand);
      setDModel(d.model);
      setDCat(d.product_category);
      setDUnitType(d.unit_type);
      setDSplitType(d.split_type);
      setDKw(d.capacity_kw ? String(d.capacity_kw) : '');
      setDDims(d.dimensions);
      setDWeight(d.weight_kg ? String(d.weight_kg) : '');
      setDCompat(d.compatible_devices.join(', '));
      setDReqs(d.installation_requirements.join(', '));
      setDSkills(d.required_skills.join(', '));
      setDComplexity(d.installation_complexity);
      setDDuration(d.historical_duration_minutes ? String(d.historical_duration_minutes) : '');
      setShowModal(true);
    },
    archiveTechnician: async (id: string) => {
      await api.updateTechnician(id, { archived: true });
      await onRefresh();
    },
    archiveDevice: async (id: string) => {
      await api.updateDevice(id, { archived: true });
      await onRefresh();
    },
    archiveVehicle: async (id: string) => {
      await api.updateVehicle(id, { archived: true });
      await onRefresh();
    },
    archiveTool: async (id: string) => {
      await api.updateTool(id, { archived: true });
      await onRefresh();
    },
  };

  const makeActionFormatter = useCallback(
    (onEdit?: (row: any) => void, onArchive?: (id: string) => void) => (cell: any) => {
      const wrap = document.createElement('div');
      wrap.className = 'flex items-center justify-end gap-2';
      const rowData = cell.getRow().getData();
      if (onEdit) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.textContent = 'Bewerken';
        editBtn.className = 'text-xs font-semibold text-[#17283E] dark:text-[#36D9AE] hover:underline';
        editBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          onEdit(rowData);
        });
        wrap.appendChild(editBtn);
      }
      if (onArchive) {
        const archBtn = document.createElement('button');
        archBtn.type = 'button';
        archBtn.textContent = 'Archiveren';
        archBtn.className = 'text-xs text-slate-400 hover:text-rose-500';
        archBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          onArchive(rowData.id);
        });
        wrap.appendChild(archBtn);
      }
      return wrap;
    },
    []
  );

  const techRows = useMemo(
    () =>
      filteredTechs.map((t) => ({
        ...t,
        calendar_color: technicianCalendarColor(t, technicians.findIndex((technician) => technician.id === t.id)),
        warehouse_name: warehouses.find((w) => w.id === t.main_warehouse_id)?.name || 'Onbekend',
        skills_text: t.skills.join(', '),
        brands_text: t.supported_brands.join(', '),
        training_summary: t.notes.match(/Opleidingssimulatie: ([^.]+)\./)?.[1] || 'Niet beschikbaar',
        auth_summary: [
          t.can_work_independently === true ? 'Zelfstandig' : t.can_work_independently === false ? 'Helper' : 'Zelfst.: ?',
          t.can_work_at_height === true ? 'Hoogtewerk' : t.can_work_at_height === false ? 'Geen hoogte' : null,
          t.has_driving_license === true ? 'Rijbewijs' : t.has_driving_license === false ? 'Geen rijbewijs' : null,
        ]
          .filter(Boolean)
          .join(' · '),
        validation_label: `${VALIDATION_LABELS[t.validation_status]} (${SOURCE_LABELS[t.source]})`,
      })),
    [filteredTechs, warehouses]
  );

  const techColumns = useMemo(
    () => [
      {
        title: 'Naam',
        field: 'name',
        editor: 'input',
        headerSort: true,
        minWidth: 140,
        formatter: (cell: any) => {
          const wrap = document.createElement('div');
          wrap.className = 'flex items-center gap-2 font-medium';
          const colorMarker = document.createElement('span');
          colorMarker.className = 'inline-block h-3 w-3 shrink-0 rounded-full ring-1 ring-black/10';
          colorMarker.style.backgroundColor = cell.getRow().getData().calendar_color || TECHNICIAN_CALENDAR_COLORS[0];
          colorMarker.setAttribute('aria-label', `Kalenderkleur ${cell.getRow().getData().calendar_color || TECHNICIAN_CALENDAR_COLORS[0]}`);
          const name = document.createElement('span');
          name.textContent = String(cell.getValue() || '');
          wrap.append(colorMarker, name);
          return wrap;
        },
      },
      {
        title: 'Statuut',
        field: 'employment_type',
        editor: 'list',
        editorParams: { values: { werknemer: 'Werknemer', onderaannemer: 'Onderaannemer' } },
        width: 120,
      },
      { title: 'Hoofdmagazijn', field: 'warehouse_name', minWidth: 120 },
      { title: 'Startlocatie', field: 'start_location', editor: 'input', minWidth: 120 },
      { title: 'Competenties', field: 'skills_text', editor: 'input', minWidth: 170 },
      { title: 'Opleidingssimulatie', field: 'training_summary', minWidth: 220 },
      { title: 'Bevoegdheden', field: 'auth_summary', minWidth: 140 },
      {
        title: 'Capaciteit (u)',
        field: 'daily_capacity_hours',
        editor: 'number',
        hozAlign: 'right',
        width: 110,
      },
      { title: 'Validatie & bron', field: 'validation_label', minWidth: 150 },
      {
        title: 'Acties',
        field: '_actions',
        headerSort: false,
        hozAlign: 'right',
        width: 150,
        formatter: makeActionFormatter(
          (row) => {
            const orig = technicians.find((x) => x.id === row.id);
            if (orig) callbacksRef.current.openEditTech(orig);
          },
          (id) => callbacksRef.current.archiveTechnician(id)
        ),
      },
    ],
    [makeActionFormatter, technicians]
  );

  const deviceRows = useMemo(
    () =>
      filteredDevices.map((d) => ({
        ...d,
        skills_text: d.required_skills.join(', '),
      })),
    [filteredDevices]
  );

  const deviceColumns = useMemo(
    () => [
      { title: 'Merk', field: 'brand', editor: 'input', minWidth: 110 },
      { title: 'Model', field: 'model', editor: 'input', minWidth: 150 },
      { title: 'Categorie', field: 'product_category', editor: 'input', minWidth: 130 },
      {
        title: 'Type',
        field: 'unit_type',
        editor: 'list',
        editorParams: { values: { binnenunit: 'binnenunit', buitenunit: 'buitenunit', set: 'set' } },
        width: 105,
      },
      {
        title: 'Split',
        field: 'split_type',
        editor: 'list',
        editorParams: { values: { 'single-split': 'single-split', 'multi-split': 'multi-split', onbekend: 'onbekend' } },
        width: 110,
      },
      { title: 'Vermogen (kW)', field: 'capacity_kw', editor: 'number', hozAlign: 'right', width: 115 },
      { title: 'Afmetingen', field: 'dimensions', editor: 'input', minWidth: 150, formatter: (cell: any) => cell.getValue() || 'Niet ingevuld' },
      { title: 'Gewicht (kg)', field: 'weight_kg', editor: 'number', hozAlign: 'right', width: 115, formatter: (cell: any) => cell.getValue() == null ? 'Niet ingevuld' : cell.getValue() },
      { title: 'Vereiste competenties', field: 'skills_text', editor: 'input', minWidth: 160 },
      { title: 'Hist. duur (min)', field: 'historical_duration_minutes', editor: 'number', hozAlign: 'right', width: 125 },
      {
        title: 'Complexiteit',
        field: 'installation_complexity',
        editor: 'list',
        editorParams: { values: { laag: 'laag', gemiddeld: 'gemiddeld', hoog: 'hoog', onbekend: 'onbekend' } },
        width: 115,
      },
      {
        title: 'Acties',
        field: '_actions',
        headerSort: false,
        hozAlign: 'right',
        width: 150,
        formatter: makeActionFormatter(
          (row) => {
            const orig = devices.find((x) => x.id === row.id);
            if (orig) callbacksRef.current.openEditDevice(orig);
          },
          (id) => callbacksRef.current.archiveDevice(id)
        ),
      },
    ],
    [makeActionFormatter, devices]
  );

  const vehicleRows = useMemo(
    () =>
      filteredVehicles.map((v) => ({
        ...v,
        warehouse_name: warehouses.find((w) => w.id === v.home_warehouse_id)?.name || '—',
        ladder_label: v.has_ladder_rack ? 'Ja' : 'Nee',
      })),
    [filteredVehicles, warehouses]
  );

  const vehicleColumns = useMemo(
    () => [
      { title: 'Voertuig', field: 'name', editor: 'input', minWidth: 150 },
      { title: 'Type', field: 'vehicle_type', editor: 'input', width: 130 },
      { title: 'Nummerplaat', field: 'license_plate', editor: 'input', width: 130 },
      { title: 'Magazijn', field: 'warehouse_name', minWidth: 130 },
      { title: 'Ladderdrager', field: 'ladder_label', width: 110 },
      {
        title: 'Status',
        field: 'status',
        editor: 'list',
        editorParams: { values: { beschikbaar: 'beschikbaar', in_gebruik: 'in_gebruik', onderhoud: 'onderhoud' } },
        width: 120,
      },
      {
        title: 'Acties',
        field: '_actions',
        headerSort: false,
        hozAlign: 'right',
        width: 110,
        formatter: makeActionFormatter(undefined, (id) => callbacksRef.current.archiveVehicle(id)),
      },
    ],
    [makeActionFormatter]
  );

  const toolRows = useMemo(
    () =>
      filteredTools.map((tl) => ({
        ...tl,
        warehouse_name: warehouses.find((w) => w.id === tl.warehouse_id)?.name || '—',
      })),
    [filteredTools, warehouses]
  );

  const toolColumns = useMemo(
    () => [
      { title: 'Gereedschap', field: 'name', editor: 'input', minWidth: 160 },
      { title: 'Categorie', field: 'category', editor: 'input', width: 140 },
      { title: 'Serienummer', field: 'serial_number', editor: 'input', width: 140 },
      { title: 'Magazijn', field: 'warehouse_name', minWidth: 130 },
      {
        title: 'Status',
        field: 'status',
        editor: 'list',
        editorParams: { values: { beschikbaar: 'beschikbaar', uitgeleend: 'uitgeleend', keuring_nodig: 'keuring_nodig' } },
        width: 135,
      },
      {
        title: 'Acties',
        field: '_actions',
        headerSort: false,
        hozAlign: 'right',
        width: 110,
        formatter: makeActionFormatter(undefined, (id) => callbacksRef.current.archiveTool(id)),
      },
    ],
    [makeActionFormatter]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1220] dark:text-[#F0F5F9]">{meta.title}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">{meta.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onGoToImport}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C30] text-xs font-semibold text-[#0B1220] dark:text-[#F0F5F9]"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>CSV importeren</span>
          </button>
          {['techniekers', 'toestellen', 'magazijnen'].includes(section) && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C30] text-xs font-semibold text-[#0B1220] dark:text-[#F0F5F9]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV exporteren</span>
            </button>
          )}
          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#36D9AE] hover:bg-[#2cc49b] text-[#0B1220] text-xs font-bold"
          >
            <Plus className="w-4 h-4" />
            <span>{meta.cta}</span>
          </button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Zoek in ${meta.title.toLowerCase()}...`}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] pl-9 pr-3 py-2 text-sm"
          />
        </div>
        {(section === 'techniekers' || section === 'toestellen') && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] px-3 py-2 text-sm"
          >
            <option value="alle">Alle validatiestatussen</option>
            <option value="gevalideerd">Gevalideerd</option>
            <option value="te_controleren">Te controleren</option>
            <option value="onbekend">Onbekend</option>
          </select>
        )}
      </div>

      {/* CONTENT BY SECTION */}
      {section === 'techniekers' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] overflow-hidden">
          {filteredTechs.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <div className="text-sm font-semibold">Nog geen techniekers geregistreerd</div>
              <p className="text-xs text-slate-500">Voeg in minder dan 1 minuut een technieker toe of importeer via CSV.</p>
              <button type="button" onClick={openNewForm} className="px-4 py-2 rounded-lg bg-[#36D9AE] text-[#0B1220] text-xs font-bold">
                + Eerste technieker toevoegen
              </button>
            </div>
          ) : (
            <div>
              <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
                <span>Tabulator bewerkbaar raster · Klik op een cel om rechtstreeks te wijzigen</span>
                <span className="font-mono">{filteredTechs.length} technieker(s)</span>
              </div>
              <TabulatorGrid
                data={techRows}
                columns={techColumns}
                columnsKey={`tech-${warehouses.length}-${technicians.length}`}
                onCellEdited={async (rowData, field, value) => {
                  const patch: Record<string, any> = {};
                  if (field === 'skills_text') {
                    patch.skills = String(value || '')
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean);
                  } else if (field === 'daily_capacity_hours') {
                    patch.daily_capacity_hours = value === '' || value === null ? null : Number(value);
                  } else {
                    patch[field] = value;
                  }
                  await api.updateTechnician(rowData.id, patch);
                  await onRefresh();
                }}
              />
            </div>
          )}
        </div>
      )}

      {section === 'teams' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {teams.length === 0 ? (
            <div className="col-span-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-12 text-center space-y-3">
              <div className="text-sm font-semibold">Nog geen vaste teams samengesteld</div>
              <p className="text-xs text-slate-500">Maak vaste ploegen aan van 1, 2, 3 of 4+ techniekers, of laat OptiGrid dynamische ploegen vormen.</p>
              <button type="button" onClick={openNewForm} className="px-4 py-2 rounded-lg bg-[#36D9AE] text-[#0B1220] text-xs font-bold">
                + Nieuw team aanmaken
              </button>
            </div>
          ) : (
            teams.map((tm) => {
              const members = tm.member_ids.map((id) => technicians.find((t) => t.id === id)?.name || 'Onbekend');
              const wh = warehouses.find((w) => w.id === tm.base_warehouse_id);
              return (
                <div key={tm.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-bold text-sm text-[#0B1220] dark:text-[#F0F5F9]">{tm.name}</h3>
                    <span className="text-xs font-semibold capitalize text-[#17283E] dark:text-[#36D9AE]">{tm.team_type}</span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    Leden ({members.length}): {members.join(', ') || 'Geen leden'}
                  </div>
                  <div className="text-xs text-slate-500">Basismagazijn: {wh?.name || 'Onbekend'}</div>
                  <div className="pt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await api.updateTeam(tm.id, { archived: true });
                        await onRefresh();
                      }}
                      className="text-xs text-slate-400 hover:text-rose-500"
                    >
                      Archiveren
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {section === 'toestellen' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] overflow-hidden">
          {filteredDevices.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <div className="text-sm font-semibold">Nog geen toestellen in de databank</div>
              <p className="text-xs text-slate-500">Voeg een toestel toe of laad een technische fiche op voor automatische Codex CLI-extractie.</p>
              <button type="button" onClick={openNewForm} className="px-4 py-2 rounded-lg bg-[#36D9AE] text-[#0B1220] text-xs font-bold">
                + Toestel toevoegen
              </button>
            </div>
          ) : (
            <div>
              <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
                <span>Tabulator bewerkbaar raster · Klik op een cel om rechtstreeks te wijzigen</span>
                <span className="font-mono">{filteredDevices.length} toestel(len)</span>
              </div>
              <TabulatorGrid
                data={deviceRows}
                columns={deviceColumns}
                columnsKey={`devices-${devices.length}`}
                onCellEdited={async (rowData, field, value) => {
                  const patch: Record<string, any> = {};
                  if (field === 'skills_text') {
                    patch.required_skills = String(value || '')
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean);
                  } else if (field === 'capacity_kw' || field === 'weight_kg' || field === 'historical_duration_minutes') {
                    patch[field] = value === '' || value === null ? null : Number(value);
                  } else {
                    patch[field] = value;
                  }
                  await api.updateDevice(rowData.id, patch);
                  await onRefresh();
                }}
              />
            </div>
          )}
        </div>
      )}

      {section === 'magazijnen' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {warehouses.map((w) => {
            const assignedTechs = technicians.filter((t) => t.main_warehouse_id === w.id);
            return (
              <div key={w.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-display font-bold text-base text-[#0B1220] dark:text-[#F0F5F9]">{w.name}</h3>
                    <div className="text-xs text-slate-500 mt-0.5">{w.address}, {w.postal_code} {w.city}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(w.id);
                      setWName(w.name);
                      setWAddress(w.address);
                      setWPostal(w.postal_code);
                      setWCity(w.city);
                      setWHours(w.opening_hours);
                      setWMaterials(w.available_materials.join(', '));
                      setWNotes(w.logistics_notes);
                      setShowModal(true);
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-[#0B1220] dark:hover:text-[#F0F5F9]"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  <strong>Openingsuren:</strong> {w.opening_hours}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  <strong>Toegewezen techniekers ({assignedTechs.length}):</strong>{' '}
                  {assignedTechs.map((t) => t.name).join(', ') || 'Nog geen toegewezen'}
                </div>
                <div className="text-xs text-slate-500">
                  <strong>Materialen:</strong> {w.available_materials.join(', ') || '—'}
                </div>
                {w.logistics_notes && <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">{w.logistics_notes}</p>}
              </div>
            );
          })}
        </div>
      )}

      {section === 'voertuigen' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] overflow-hidden">
          {filteredVehicles.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <div className="text-xs text-slate-500">Nog geen voertuigen geregistreerd.</div>
              <button type="button" onClick={openNewForm} className="px-4 py-2 rounded-lg bg-[#36D9AE] text-[#0B1220] text-xs font-bold">
                + Nieuw voertuig
              </button>
            </div>
          ) : (
            <TabulatorGrid
              data={vehicleRows}
              columns={vehicleColumns}
              columnsKey={`vehicles-${warehouses.length}`}
              onCellEdited={async (rowData, field, value) => {
                await api.updateVehicle(rowData.id, { [field]: value });
                await onRefresh();
              }}
            />
          )}
        </div>
      )}

      {section === 'gereedschappen' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] overflow-hidden">
          {filteredTools.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <div className="text-xs text-slate-500">Nog geen gereedschappen geregistreerd.</div>
              <button type="button" onClick={openNewForm} className="px-4 py-2 rounded-lg bg-[#36D9AE] text-[#0B1220] text-xs font-bold">
                + Nieuw gereedschap
              </button>
            </div>
          ) : (
            <TabulatorGrid
              data={toolRows}
              columns={toolColumns}
              columnsKey={`tools-${warehouses.length}`}
              onCellEdited={async (rowData, field, value) => {
                await api.updateTool(rowData.id, { [field]: value });
                await onRefresh();
              }}
            />
          )}
        </div>
      )}

      {section === 'technische-kennis' && (
        <div className="space-y-3">
          {knowledge.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-12 text-center text-xs text-slate-500">
              Nog geen geleerde kennisregels opgeslagen. Beantwoord vragen in AI Vragen of voeg handmatig een regel toe.
            </div>
          ) : (
            knowledge.map((k) => (
              <div key={k.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <span className="font-semibold uppercase text-[#17283E] dark:text-[#36D9AE]">Bereik: {k.scope}</span>
                    <span>·</span>
                    <span>{k.category}</span>
                    <span>·</span>
                    <span>{SOURCE_LABELS[k.source]}</span>
                    <span>·</span>
                    <span>Status: <strong>{k.status}</strong></span>
                  </div>
                  <h3 className="font-display font-bold text-sm text-[#0B1220] dark:text-[#F0F5F9]">{k.title}</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{k.answer_text}</p>
                  <div className="text-[11px] text-slate-400">Bijgewerkt: {formatDateTimeBE(k.updated_at)} · Hergebruikt: {k.usage_count}x</div>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(k.id);
                      setKTitle(k.title);
                      setKScope(k.scope);
                      setKCategory(k.category);
                      setKAnswer(k.answer_text);
                      setKStatus(k.status);
                      setShowModal(true);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
                  >
                    Bewerken
                  </button>
                  {k.status === 'actief' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.updateKnowledge(k.id, { status: 'verouderd' });
                        await onRefresh();
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 font-semibold"
                    >
                      Ongeldig maken
                    </button>
                  )}
                  {k.status !== 'gearchiveerd' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.updateKnowledge(k.id, { status: 'gearchiveerd' });
                        await onRefresh();
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500"
                    >
                      Archiveren
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C30] p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#0B1220] dark:text-[#F0F5F9]">
                {editingId ? `${meta.title} bewerken` : meta.cta}
              </h2>
              <button type="button" onClick={() => setShowModal(false)} className="text-xs text-slate-500">
                Sluiten
              </button>
            </div>

            {section === 'techniekers' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="mb-1 flex items-center gap-2 font-semibold">
                    <span className="inline-block h-3.5 w-3.5 rounded-full ring-1 ring-black/10" style={{ backgroundColor: tCalendarColor }} aria-label={`Kalenderkleur ${tCalendarColor}`} />
                    Naam *
                  </label>
                  <input required value={tName} onChange={(e) => setTName(e.target.value)} placeholder="bv. Pieter Claes" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1" htmlFor="technician-calendar-color">Kalenderkleur</label>
                  <div className="flex items-center gap-2">
                    <input
                      id="technician-calendar-color"
                      type="color"
                      value={tCalendarColor}
                      onChange={(e) => setTCalendarColor(e.target.value.toUpperCase())}
                      className="h-9 w-12 cursor-pointer rounded border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-[#0B1220]"
                      aria-label="Kalenderkleur kiezen"
                    />
                    <span className="font-mono text-[11px] text-slate-500">{tCalendarColor}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Kleurenpalet">
                    {TECHNICIAN_CALENDAR_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setTCalendarColor(color)}
                        className={`h-5 w-5 rounded-full ring-1 ring-black/10 ${tCalendarColor.toUpperCase() === color ? 'outline outline-2 outline-offset-1 outline-slate-500' : ''}`}
                        style={{ backgroundColor: color }}
                        aria-label={`Kies kleur ${color}`}
                        aria-pressed={tCalendarColor.toUpperCase() === color}
                        title={color}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Statuut</label>
                  <select value={tType} onChange={(e) => setTType(e.target.value as any)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                    <option value="werknemer">Werknemer</option>
                    <option value="onderaannemer">Onderaannemer</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Hoofdmagazijn</label>
                  <select value={tMainWh} onChange={(e) => setTMainWh(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                    <option value="">Onbekend</option>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Startlocatie (postcode/gemeente)</label>
                  <input value={tStartLoc} onChange={(e) => setTStartLoc(e.target.value)} placeholder="bv. 3960 Bree" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Overige competenties (komma-gescheiden)</label>
                  <input
                    value={tSkills}
                    onChange={(e) => {
                      const value = e.target.value;
                      const parsedSkills = value.split(',').map((skill) => skill.trim()).filter(Boolean);
                      setTSkills(value);
                      setTMultisplitSkills(
                        MULTISPLIT_SKILL_OPTIONS.filter((skill) => parsedSkills.some((parsed) => parsed.toLowerCase() === skill.toLowerCase())),
                      );
                    }}
                    placeholder="bv. Koeltechnisch certificaat cat. I, Single-split montage"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
                  />
                  <fieldset className="mt-3 rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                    <legend className="px-1 font-semibold">Multi-split competenties</legend>
                    <p className="mb-2 text-[11px] text-slate-500">Vink alleen montagecapaciteiten aan die voor deze testtechnieker gelden.</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {MULTISPLIT_SKILL_OPTIONS.map((skill) => (
                        <label key={skill} className="flex items-start gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60">
                          <input
                            type="checkbox"
                            checked={tMultisplitSkills.includes(skill)}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              const current = tSkills.split(',').map((value) => value.trim()).filter(Boolean);
                              const next = checked
                                ? [...current, skill]
                                : current.filter((value) => value.toLowerCase() !== skill.toLowerCase());
                              const unique = Array.from(new Set(next));
                              setTSkills(unique.join(', '));
                              setTMultisplitSkills((selected) =>
                                checked
                                  ? selected.includes(skill) ? selected : [...selected, skill]
                                  : selected.filter((value) => value !== skill),
                              );
                            }}
                            className="mt-0.5 h-4 w-4 accent-[#36D9AE]"
                          />
                          <span>{skill}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Ondersteunde merken</label>
                  <input value={tBrands} onChange={(e) => setTBrands(e.target.value)} placeholder="bv. Daikin, Mitsubishi Electric" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Ondersteunde installatietypes</label>
                  <input value={tInstallTypes} onChange={(e) => setTInstallTypes(e.target.value)} placeholder="bv. Single-split wandmodel" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Rijbewijs</label>
                  <select value={tLicense} onChange={(e) => setTLicense(e.target.value as TriBool)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                    <option value="ja">Ja</option>
                    <option value="nee">Nee</option>
                    <option value="onbekend">Onbekend</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Kan zelfstandig werken</label>
                  <select value={tIndep} onChange={(e) => setTIndep(e.target.value as TriBool)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                    <option value="onbekend">Onbekend</option>
                    <option value="ja">Ja</option>
                    <option value="nee">Nee</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Kan op hoogte werken</label>
                  <select value={tHeight} onChange={(e) => setTHeight(e.target.value as TriBool)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                    <option value="onbekend">Onbekend</option>
                    <option value="ja">Ja</option>
                    <option value="nee">Nee</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Kan als helper optreden</label>
                  <select value={tHelper} onChange={(e) => setTHelper(e.target.value as TriBool)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                    <option value="onbekend">Onbekend</option>
                    <option value="ja">Ja</option>
                    <option value="nee">Nee</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Kan team leiden</label>
                  <select value={tLead} onChange={(e) => setTLead(e.target.value as TriBool)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                    <option value="onbekend">Onbekend</option>
                    <option value="ja">Ja</option>
                    <option value="nee">Nee</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Deelname dynamische teams</label>
                  <select value={tDynamic} onChange={(e) => setTDynamic(e.target.value as TriBool)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                    <option value="ja">Ja</option>
                    <option value="nee">Nee</option>
                    <option value="onbekend">Onbekend</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Indicatieve dagcapaciteit (uren)</label>
                  <input type="number" step="0.5" value={tCap} onChange={(e) => setTCap(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Ervaring (jaren)</label>
                  <input type="number" step="0.5" value={tExp} onChange={(e) => setTExp(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Operationele beperkingen</label>
                  <input value={tRestrictions} onChange={(e) => setTRestrictions(e.target.value)} placeholder="bv. Geen dakwerken boven 4m" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Notities & beschikbaarheid</label>
                  <input value={tNotes} onChange={(e) => setTNotes(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
              </div>
            )}

            {section === 'teams' && (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Teamnaam *</label>
                  <input required value={tmName} onChange={(e) => setTmName(e.target.value)} placeholder="bv. Ploeg Bree-1" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Type</label>
                    <select value={tmType} onChange={(e) => setTmType(e.target.value as any)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                      <option value="vast">Vast team</option>
                      <option value="dynamisch">Dynamisch team</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Basismagazijn</label>
                    <select value={tmWh} onChange={(e) => setTmWh(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                      <option value="">Geen</option>
                      {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Selecteer leden (1, 2, 3, 4+ techniekers)</label>
                  <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg p-2.5">
                    {technicians.map((t) => (
                      <label key={t.id} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tmMembers.includes(t.id)}
                          onChange={(e) =>
                            setTmMembers((prev) => (e.target.checked ? [...prev, t.id] : prev.filter((x) => x !== t.id)))
                          }
                          className="accent-[#36D9AE]"
                        />
                        <span>{t.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {section === 'toestellen' && (
              <div className="space-y-4 text-xs">
                {/* Auto extract from PDF / doc */}
                <div className="rounded-lg border border-dashed border-[#36D9AE]/60 bg-[#36D9AE]/5 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#36D9AE] shrink-0" />
                    <span>Upload technische fiche (PDF of tekst) voor automatische Codex CLI / Docling-extractie</span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#17283E] text-[#36D9AE] font-semibold cursor-pointer shrink-0">
                    {extractingDoc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                    <span>{extractingDoc ? 'Extraheren...' : 'Bestand kiezen'}</span>
                    <input
                      type="file"
                      accept=".pdf,.txt,.md,.csv"
                      className="hidden"
                      onChange={(e) => handleExtractDeviceDoc(e.target.files?.[0])}
                    />
                  </label>
                </div>
                {extractMsg && <div className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#0B1220] p-2 rounded">{extractMsg}</div>}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Merk *</label>
                    <input required value={dBrand} onChange={(e) => setDBrand(e.target.value)} placeholder="bv. Daikin" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Model *</label>
                    <input required value={dModel} onChange={(e) => setDModel(e.target.value)} placeholder="bv. Perfera FTXM35A" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Unittype</label>
                    <select value={dUnitType} onChange={(e) => setDUnitType(e.target.value as any)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                      <option value="binnenunit">Binnenunit</option>
                      <option value="buitenunit">Buitenunit</option>
                      <option value="set">Complete set (BU + buitenunit)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Split-type</label>
                    <select value={dSplitType} onChange={(e) => setDSplitType(e.target.value as any)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                      <option value="single-split">Single-split</option>
                      <option value="multi-split">Multi-split</option>
                      <option value="onbekend">Onbekend</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Vermogen (kW)</label>
                    <input type="number" step="0.1" value={dKw} onChange={(e) => setDKw(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Historische installatieduur (min)</label>
                    <input type="number" value={dDuration} onChange={(e) => setDDuration(e.target.value)} placeholder="bv. 210" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Afmetingen</label>
                    <input value={dDims} onChange={(e) => setDDims(e.target.value)} placeholder="bv. 298 x 804 x 252 mm" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Gewicht (kg)</label>
                    <input type="number" step="0.1" value={dWeight} onChange={(e) => setDWeight(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold mb-1">Vereiste competenties (komma-gescheiden)</label>
                    <input value={dSkills} onChange={(e) => setDSkills(e.target.value)} placeholder="bv. Koeltechnisch certificaat cat. I, Single-split" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold mb-1">Installatievereisten (komma-gescheiden)</label>
                    <input value={dReqs} onChange={(e) => setDReqs(e.target.value)} placeholder="bv. Kernboring 65mm, Koelleiding 1/4-3/8" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                  </div>
                </div>
              </div>
            )}

            {section === 'magazijnen' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Magazijnnaam *</label>
                  <input required value={wName} onChange={(e) => setWName(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Openingsuren</label>
                  <input value={wHours} onChange={(e) => setWHours(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Adres</label>
                  <input value={wAddress} onChange={(e) => setWAddress(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Postcode</label>
                  <input value={wPostal} onChange={(e) => setWPostal(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Gemeente</label>
                  <input value={wCity} onChange={(e) => setWCity(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Beschikbare materialen (komma-gescheiden)</label>
                  <input value={wMaterials} onChange={(e) => setWMaterials(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Logistieke informatie</label>
                  <input value={wNotes} onChange={(e) => setWNotes(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
              </div>
            )}

            {section === 'voertuigen' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Voertuignaam *</label>
                  <input required value={vName} onChange={(e) => setVName(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Nummerplaat</label>
                  <input value={vPlate} onChange={(e) => setVPlate(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Magazijn</label>
                  <select value={vWh} onChange={(e) => setVWh(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                    <option value="">Geen</option>
                    {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </div>
                <label className="flex items-center gap-2 pt-5">
                  <input type="checkbox" checked={vLadder} onChange={(e) => setVLadder(e.target.checked)} className="accent-[#36D9AE]" />
                  <span>Voorzien van ladderdrager</span>
                </label>
              </div>
            )}

            {section === 'gereedschappen' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Naam *</label>
                  <input required value={tlName} onChange={(e) => setTlName(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Categorie</label>
                  <input value={tlCat} onChange={(e) => setTlCat(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Serienummer</label>
                  <input value={tlSerial} onChange={(e) => setTlSerial(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Magazijn</label>
                  <select value={tlWh} onChange={(e) => setTlWh(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                    <option value="">Geen</option>
                    {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </div>
              </div>
            )}

            {section === 'technische-kennis' && (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Titel / vraag *</label>
                  <input required value={kTitle} onChange={(e) => setKTitle(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Toepassingsbereik</label>
                    <select value={kScope} onChange={(e) => setKScope(e.target.value as any)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                      <option value="opdracht">Deze opdracht</option>
                      <option value="toestelmodel">Toestelmodel</option>
                      <option value="installatietype">Installatietype</option>
                      <option value="bedrijf">Bedrijf</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Categorie</label>
                    <input value={kCategory} onChange={(e) => setKCategory(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Gevalideerde kennisregel *</label>
                  <textarea required rows={3} value={kAnswer} onChange={(e) => setKAnswer(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold">
                Annuleren
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-[#36D9AE] text-[#0B1220] text-xs font-bold">
                {saving ? 'Opslaan...' : 'Opslaan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
