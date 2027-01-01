import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  FileSpreadsheet,
  Link2,
  RotateCcw,
  Save,
  Unlink,
  X,
} from 'lucide-react';
import {
  DEFAULT_LETTERHEAD,
  createSafeId,
  type CurriculumPlan,
  type EffectiveWeekPlan,
  type LearningMaterial,
  type LearningObjective,
  type SchoolCalendar,
  type SchoolClass,
  type Semester,
  type TpAtpMappingDoc,
  type UserProfile,
} from '../../types/edulog';
import { resolveSchoolId } from '../../utils/adminCalc';
import { readJsonStorage, writeJsonStorage } from '../../utils/safeStorage';
import {
  fetchCloudProtaPromesConfig,
  saveCloudProtaPromesConfig,
} from '../../services/protaPromesCloudSync';
import {
  AGENDA_CODE_META,
  buildPromesItemsFromProtaMatrix,
  buildPromesWeekGrid,
  buildProtaMatrixFromMapping,
  buildProtaMatrixMarkdown,
  buildProtaPromesMarkdown,
  distributePromesSequential,
  exportProtaPromesExcel,
  type PromesAgendaCode,
  type PromesDistributionResult,
  type PromesWeekGridResult,
  type ProtaAtpMergeGroup,
  type ProtaItem,
  type ProtaPromesPlan,
  type ProtaSemesterFilter,
} from '../../utils/protaPromesCalc';

interface ProtaPromesViewProps {
  user: UserProfile;
  activeClass: SchoolClass | null;
  schoolCalendars: SchoolCalendar[];
  effectiveWeeks: EffectiveWeekPlan[];
  curriculumPlans: CurriculumPlan[];
  tpAtpMappings: TpAtpMappingDoc[];
  tps: LearningObjective[];
  materials: LearningMaterial[];
  activeSemester?: Semester;
  onSemesterChange?: (sem: Semester) => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

type SemesterScope = 'Ganjil' | 'Genap' | 'Keduanya';

function pickBestCalendar(
  calendars: SchoolCalendar[],
  semester: Semester,
  academicYear: string,
): SchoolCalendar | null {
  const sorted = [...calendars].sort((a, b) => {
    const aPub = a.status === 'published' ? 0 : 1;
    const bPub = b.status === 'published' ? 0 : 1;
    return aPub - bPub || b.updatedAt.localeCompare(a.updatedAt);
  });
  return (
    sorted.find((c) => c.semester === semester && c.academicYear === academicYear) ||
    sorted.find((c) => c.semester === semester) ||
    sorted.find((c) => c.academicYear === academicYear) ||
    sorted[0] ||
    null
  );
}

function pickBestRpe(
  plans: EffectiveWeekPlan[],
  semester: Semester,
  subject: string,
  academicYear: string,
): EffectiveWeekPlan | null {
  const normSubj = subject.trim().toLowerCase();
  const sorted = [...plans].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (
    sorted.find(
      (p) =>
        p.semester === semester &&
        p.subject.trim().toLowerCase() === normSubj &&
        p.academicYear === academicYear,
    ) ||
    sorted.find(
      (p) => p.semester === semester && p.subject.trim().toLowerCase() === normSubj,
    ) ||
    sorted.find((p) => p.semester === semester && p.academicYear === academicYear) ||
    sorted.find((p) => p.semester === semester) ||
    null
  );
}

export function ProtaPromesView({
  user,
  activeClass,
  schoolCalendars,
  effectiveWeeks,
  curriculumPlans,
  tpAtpMappings,
  tps,
  materials,
  activeSemester,
  onSemesterChange,
  notify,
}: ProtaPromesViewProps) {
  const schoolId = resolveSchoolId(user);
  const storageKey = `edulog_prota_promes_${user.uid}_${schoolId}`;

  const defaultAcademicYear =
    schoolCalendars[0]?.academicYear ||
    effectiveWeeks[0]?.academicYear ||
    activeClass?.academicYear ||
    '2026/2027';
  const defaultSubject =
    activeClass?.subject || effectiveWeeks[0]?.subject || user.subject || 'Bahasa Indonesia';
  const defaultGrade = activeClass?.name || effectiveWeeks[0]?.gradeLevel || 'Kelas VII';
  const defaultPhase =
    effectiveWeeks[0]?.phase ||
    tpAtpMappings[0]?.phase ||
    (user.educationLevel === 'SMP' ? 'D' : user.educationLevel === 'SD' ? 'C' : 'E');

  const createInitialPlan = (): ProtaPromesPlan => ({
    id: createSafeId('protapromes'),
    ownerId: user.uid,
    schoolId,
    academicYear: defaultAcademicYear,
    subject: defaultSubject,
    gradeLevel: defaultGrade,
    phase: defaultPhase,
    items: [],
    promesOverrides: {},
    notes: '',
    updatedAt: new Date().toISOString(),
  });

  const [plan, setPlan] = useState<ProtaPromesPlan>(() => {
    const parsed = readJsonStorage<Partial<ProtaPromesPlan> | null>(storageKey, null);
    if (parsed && Array.isArray(parsed.items)) {
      return {
        ...createInitialPlan(),
        ...parsed,
        items: parsed.items,
        promesOverrides: parsed.promesOverrides || {},
      };
    }
    return createInitialPlan();
  });

  const matrixCfgKey = `edulog_prota_matrix_cfg_${user.uid}_${schoolId}`;
  const initialMatrixCfg = useMemo(
    () =>
      readJsonStorage<{
        mappingId?: string;
        manualTargetJp?: number;
        jpOverrides?: Record<string, number>;
        semesterOverrides?: Record<string, Semester>;
        atpMergeGroups?: ProtaAtpMergeGroup[];
        matrixSemesterFilter?: ProtaSemesterFilter;
      }>(matrixCfgKey, {}),
    [matrixCfgKey],
  );
  const [matrixSemesterFilter, setMatrixSemesterFilter] = useState<ProtaSemesterFilter>(() => {
    const v = initialMatrixCfg?.matrixSemesterFilter;
    return v === 'Ganjil' || v === 'Genap' || v === '1 Tahun' ? v : 'Genap';
  });
  const [semesterScope, setSemesterScope] = useState<SemesterScope>(() =>
    matrixSemesterFilter === '1 Tahun' ? 'Keduanya' : matrixSemesterFilter,
  );
  const [fallbackJpPerWeek, setFallbackJpPerWeek] = useState<number>(
    effectiveWeeks[0]?.jpPerWeek || 0,
  );
  const [isExporting, setIsExporting] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const [selectedMatrixDocId] = useState<string>(() => initialMatrixCfg?.mappingId || '');
  const [matrixManualTargetJp, setMatrixManualTargetJp] = useState<number>(() =>
    typeof initialMatrixCfg?.manualTargetJp === 'number' && initialMatrixCfg.manualTargetJp >= 0
      ? initialMatrixCfg.manualTargetJp
      : 0,
  );
  const [matrixJpOverrides, setMatrixJpOverrides] = useState<Record<string, number>>(() =>
    initialMatrixCfg?.jpOverrides && typeof initialMatrixCfg.jpOverrides === 'object'
      ? initialMatrixCfg.jpOverrides
      : {},
  );
  const [matrixSemesterOverrides, setMatrixSemesterOverrides] = useState<Record<string, Semester>>(() =>
    initialMatrixCfg?.semesterOverrides && typeof initialMatrixCfg.semesterOverrides === 'object'
      ? initialMatrixCfg.semesterOverrides
      : {},
  );
  const [matrixAtpMergeGroups, setMatrixAtpMergeGroups] = useState<ProtaAtpMergeGroup[]>(() =>
    Array.isArray(initialMatrixCfg?.atpMergeGroups)
      ? initialMatrixCfg.atpMergeGroups.filter(
          (g) => g && typeof g.id === 'string' && Array.isArray(g.memberKeys) && g.memberKeys.length >= 2,
        )
      : [],
  );
  const [mergeMode, setMergeMode] = useState(false);
  const [selectedAtpForMerge, setSelectedAtpForMerge] = useState<string[]>([]);
  const [mergeTargetJpInput, setMergeTargetJpInput] = useState<string>('');

  const prevPropSemRef = useRef<Semester | undefined>(activeSemester);
  useEffect(() => {
    if (!activeSemester) return;
    if (prevPropSemRef.current === activeSemester) return;
    prevPropSemRef.current = activeSemester;
    setMatrixSemesterFilter(activeSemester);
    setSemesterScope(activeSemester);
  }, [activeSemester]);

  const handleSelectSemesterFilter = (next: ProtaSemesterFilter) => {
    setMatrixSemesterFilter(next);
    setSemesterScope(next === '1 Tahun' ? 'Keduanya' : next);
    if (next === 'Ganjil' || next === 'Genap') {
      prevPropSemRef.current = next;
      onSemesterChange?.(next);
    }
  };

  useEffect(() => {
    writeJsonStorage(matrixCfgKey, {
      mappingId: selectedMatrixDocId,
      manualTargetJp: matrixManualTargetJp,
      jpOverrides: matrixJpOverrides,
      semesterOverrides: matrixSemesterOverrides,
      atpMergeGroups: matrixAtpMergeGroups,
      matrixSemesterFilter,
    });
  }, [
    matrixCfgKey,
    selectedMatrixDocId,
    matrixManualTargetJp,
    matrixJpOverrides,
    matrixSemesterOverrides,
    matrixAtpMergeGroups,
    matrixSemesterFilter,
  ]);

  // Sync draft automatically to localStorage
  useEffect(() => {
    writeJsonStorage(storageKey, plan);
  }, [plan, storageKey]);

  // Hydrate newer Prota & Prosem config from Firestore once per user/school mount
  const cloudHydratedRef = useRef(false);
  const skipNextAutoSyncRef = useRef(false);
  useEffect(() => {
    let active = true;
    cloudHydratedRef.current = false;
    fetchCloudProtaPromesConfig(user.uid, schoolId)
      .then((cloud) => {
        if (!active) return;
        if (cloud && cloud.updatedAt) {
          const localUpdated = plan.updatedAt || '';
          const cloudIsNewer = !localUpdated || cloud.updatedAt.localeCompare(localUpdated) > 0;
          const localHasCustomCfg =
            Object.keys(matrixJpOverrides).length > 0 ||
            Object.keys(matrixSemesterOverrides).length > 0 ||
            matrixAtpMergeGroups.length > 0 ||
            Object.keys(plan.promesOverrides || {}).length > 0 ||
            matrixManualTargetJp > 0;
          if (cloudIsNewer || !localHasCustomCfg) {
            skipNextAutoSyncRef.current = true;
            const cfg = cloud.matrixConfig || {};
            if (typeof cfg.manualTargetJp === 'number' && cfg.manualTargetJp >= 0) {
              setMatrixManualTargetJp(cfg.manualTargetJp);
            }
            if (cfg.jpOverrides && typeof cfg.jpOverrides === 'object') {
              setMatrixJpOverrides(cfg.jpOverrides);
            }
            if (cfg.semesterOverrides && typeof cfg.semesterOverrides === 'object') {
              setMatrixSemesterOverrides(cfg.semesterOverrides);
            }
            if (Array.isArray(cfg.atpMergeGroups)) {
              setMatrixAtpMergeGroups(
                cfg.atpMergeGroups.filter(
                  (g): g is ProtaAtpMergeGroup =>
                    Boolean(g && typeof g.id === 'string' && Array.isArray(g.memberKeys) && g.memberKeys.length >= 2),
                ),
              );
            }
            if (
              cfg.matrixSemesterFilter === 'Ganjil' ||
              cfg.matrixSemesterFilter === 'Genap' ||
              cfg.matrixSemesterFilter === '1 Tahun'
            ) {
              setMatrixSemesterFilter(cfg.matrixSemesterFilter);
              setSemesterScope(
                cfg.matrixSemesterFilter === '1 Tahun' ? 'Keduanya' : cfg.matrixSemesterFilter,
              );
            }
            setPlan((prev) => ({
              ...prev,
              promesOverrides: cloud.promesOverrides || {},
              notes: cloud.notes || prev.notes,
              updatedAt: cloud.updatedAt,
            }));
            setLastSavedAt(cloud.updatedAt);
          }
        }
      })
      .catch((err) => {
        console.warn('Prota/Prosem cloud hydrate skipped:', err);
      })
      .finally(() => {
        if (active) cloudHydratedRef.current = true;
      });
    return () => {
      active = false;
    };
    // Run once per user/school session
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.uid, schoolId]);

  // Debounced auto-sync Prota & Prosem config to Firestore (prevents write spam on keystrokes)
  useEffect(() => {
    if (!cloudHydratedRef.current) return;
    if (skipNextAutoSyncRef.current) {
      skipNextAutoSyncRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      const nowIso = new Date().toISOString();
      void saveCloudProtaPromesConfig({
        user,
        academicYear: plan.academicYear,
        subject: plan.subject,
        gradeLevel: plan.gradeLevel,
        phase: plan.phase,
        matrixConfig: {
          mappingId: selectedMatrixDocId,
          manualTargetJp: matrixManualTargetJp,
          jpOverrides: matrixJpOverrides,
          semesterOverrides: matrixSemesterOverrides,
          atpMergeGroups: matrixAtpMergeGroups,
          matrixSemesterFilter,
        },
        promesOverrides: plan.promesOverrides || {},
        notes: plan.notes || '',
        updatedAt: nowIso,
      }).then((res) => {
        if (res.ok) {
          setLastSavedAt(nowIso);
        }
      });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    user,
    plan.academicYear,
    plan.subject,
    plan.gradeLevel,
    plan.phase,
    plan.promesOverrides,
    plan.notes,
    selectedMatrixDocId,
    matrixManualTargetJp,
    matrixJpOverrides,
    matrixSemesterOverrides,
    matrixAtpMergeGroups,
    matrixSemesterFilter,
  ]);

  const ganjilCalendar = useMemo(
    () => pickBestCalendar(schoolCalendars, 'Ganjil', plan.academicYear),
    [schoolCalendars, plan.academicYear],
  );
  const genapCalendar = useMemo(
    () => pickBestCalendar(schoolCalendars, 'Genap', plan.academicYear),
    [schoolCalendars, plan.academicYear],
  );
  const ganjilRpe = useMemo(
    () => pickBestRpe(effectiveWeeks, 'Ganjil', plan.subject, plan.academicYear),
    [effectiveWeeks, plan.subject, plan.academicYear],
  );
  const genapRpe = useMemo(
    () => pickBestRpe(effectiveWeeks, 'Genap', plan.subject, plan.academicYear),
    [effectiveWeeks, plan.subject, plan.academicYear],
  );

  const ganjilGrid = useMemo(
    () =>
      buildPromesWeekGrid({
        academicYear: plan.academicYear,
        semester: 'Ganjil',
        calendar: ganjilCalendar,
        rpePlan: ganjilRpe,
        fallbackJpPerWeek: genapRpe?.jpPerWeek || fallbackJpPerWeek,
      }),
    [plan.academicYear, ganjilCalendar, ganjilRpe, genapRpe, fallbackJpPerWeek],
  );

  const genapGrid = useMemo(
    () =>
      buildPromesWeekGrid({
        academicYear: plan.academicYear,
        semester: 'Genap',
        calendar: genapCalendar,
        rpePlan: genapRpe,
        fallbackJpPerWeek: ganjilRpe?.jpPerWeek || fallbackJpPerWeek,
      }),
    [plan.academicYear, genapCalendar, genapRpe, ganjilRpe, fallbackJpPerWeek],
  );

  const sortedMatrixMappings = useMemo(() => {
    const matrixOnly = tpAtpMappings
      .filter((m) => Array.isArray(m.matrixRows))
      .sort((a, b) => {
        const aFilled = (a.matrixRows || []).some(
          (r) => Boolean(r.element?.trim()) || (r.atpSteps?.length || 0) > 0,
        )
          ? 0
          : 1;
        const bFilled = (b.matrixRows || []).some(
          (r) => Boolean(r.element?.trim()) || (r.atpSteps?.length || 0) > 0,
        )
          ? 0
          : 1;
        return aFilled - bFilled || (b.updatedAt || '').localeCompare(a.updatedAt || '');
      });
    if (matrixOnly.length > 0) return matrixOnly;
    return [...tpAtpMappings].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }, [tpAtpMappings]);

  const ganjilTargetJp =
    matrixManualTargetJp > 0 && matrixSemesterFilter === 'Ganjil'
      ? matrixManualTargetJp
      : ganjilGrid.effectiveJpQuota > 0
        ? ganjilGrid.effectiveJpQuota
        : 102;
  const genapTargetJp =
    matrixManualTargetJp > 0 && matrixSemesterFilter === 'Genap'
      ? matrixManualTargetJp
      : genapGrid.effectiveJpQuota > 0
        ? genapGrid.effectiveJpQuota
        : 102;

  // Build semester-split matrices from allMappings so changing any ATP's SEMESTER
  // dropdown immediately moves that ATP row into Promes Ganjil or Promes Genap.
  const ganjilMatrix = useMemo(
    () =>
      buildProtaMatrixFromMapping({
        mapping: null,
        allMappings: sortedMatrixMappings,
        curriculumPlans,
        tps,
        materials,
        totalEffectiveJp: ganjilTargetJp,
        jpOverrides: matrixJpOverrides,
        semesterOverrides: matrixSemesterOverrides,
        atpMergeGroups: matrixAtpMergeGroups,
        semesterFilter: 'Ganjil',
        fallbackSubject: plan.subject,
        fallbackPhase: plan.phase,
        fallbackClassName: plan.gradeLevel,
        fallbackAcademicYear: plan.academicYear,
        fallbackSemester: 'Ganjil',
      }),
    [
      sortedMatrixMappings,
      curriculumPlans,
      tps,
      materials,
      ganjilTargetJp,
      matrixJpOverrides,
      matrixSemesterOverrides,
      matrixAtpMergeGroups,
      plan.subject,
      plan.phase,
      plan.gradeLevel,
      plan.academicYear,
    ],
  );

  const genapMatrix = useMemo(
    () =>
      buildProtaMatrixFromMapping({
        mapping: null,
        allMappings: sortedMatrixMappings,
        curriculumPlans,
        tps,
        materials,
        totalEffectiveJp: genapTargetJp,
        jpOverrides: matrixJpOverrides,
        semesterOverrides: matrixSemesterOverrides,
        atpMergeGroups: matrixAtpMergeGroups,
        semesterFilter: 'Genap',
        fallbackSubject: plan.subject,
        fallbackPhase: plan.phase,
        fallbackClassName: plan.gradeLevel,
        fallbackAcademicYear: plan.academicYear,
        fallbackSemester: 'Genap',
      }),
    [
      sortedMatrixMappings,
      curriculumPlans,
      tps,
      materials,
      genapTargetJp,
      matrixJpOverrides,
      matrixSemesterOverrides,
      matrixAtpMergeGroups,
      plan.subject,
      plan.phase,
      plan.gradeLevel,
      plan.academicYear,
    ],
  );

  const yearEffectiveTargetForMatrix =
    matrixManualTargetJp > 0
      ? matrixManualTargetJp
      : (ganjilMatrix.rows.length > 0 ? ganjilGrid.effectiveJpQuota : 0) +
          (genapMatrix.rows.length > 0 ? genapGrid.effectiveJpQuota : 0) ||
        ganjilGrid.effectiveJpQuota + genapGrid.effectiveJpQuota ||
        102;

  const protaMatrix = useMemo(() => {
    if (matrixSemesterFilter === 'Ganjil') return ganjilMatrix;
    if (matrixSemesterFilter === 'Genap') return genapMatrix;
    return buildProtaMatrixFromMapping({
      mapping: null,
      allMappings: sortedMatrixMappings,
      curriculumPlans,
      tps,
      materials,
      totalEffectiveJp: yearEffectiveTargetForMatrix,
      jpOverrides: matrixJpOverrides,
      semesterOverrides: matrixSemesterOverrides,
      atpMergeGroups: matrixAtpMergeGroups,
      semesterFilter: '1 Tahun',
      fallbackSubject: plan.subject,
      fallbackPhase: plan.phase,
      fallbackClassName: plan.gradeLevel,
      fallbackAcademicYear: plan.academicYear,
      fallbackSemester: 'Genap',
    });
  }, [
    matrixSemesterFilter,
    ganjilMatrix,
    genapMatrix,
    sortedMatrixMappings,
    curriculumPlans,
    tps,
    materials,
    yearEffectiveTargetForMatrix,
    matrixJpOverrides,
    matrixSemesterOverrides,
    matrixAtpMergeGroups,
    plan.subject,
    plan.phase,
    plan.gradeLevel,
    plan.academicYear,
  ]);

  const ganjilItems = useMemo(
    () => buildPromesItemsFromProtaMatrix(ganjilMatrix, 'Ganjil'),
    [ganjilMatrix],
  );
  const genapItems = useMemo(
    () => buildPromesItemsFromProtaMatrix(genapMatrix, 'Genap'),
    [genapMatrix],
  );
  const allMatrixProtaItems = useMemo(
    () => [...ganjilItems, ...genapItems],
    [ganjilItems, genapItems],
  );

  const ganjilDist = useMemo(
    () =>
      distributePromesSequential(
        ganjilItems,
        ganjilGrid.weeks,
        ganjilGrid.jpPerWeek,
        plan.promesOverrides,
      ),
    [ganjilItems, ganjilGrid, plan.promesOverrides],
  );

  const genapDist = useMemo(
    () =>
      distributePromesSequential(
        genapItems,
        genapGrid.weeks,
        genapGrid.jpPerWeek,
        plan.promesOverrides,
      ),
    [genapItems, genapGrid, plan.promesOverrides],
  );

  const ganjilTotalJp = ganjilDist.totalProtaJp;
  const genapTotalJp = genapDist.totalProtaJp;
  const yearTotalJp = ganjilTotalJp + genapTotalJp;
  const yearQuotaJp = ganjilGrid.effectiveJpQuota + genapGrid.effectiveJpQuota;
  const jpPerWeekShown = ganjilGrid.jpPerWeek || genapGrid.jpPerWeek || fallbackJpPerWeek;

  const activeMatrixGrid = matrixSemesterFilter === 'Ganjil' ? ganjilGrid : genapGrid;
  const effectiveTargetJpForMatrix =
    matrixSemesterFilter === 'Ganjil'
      ? ganjilTargetJp
      : matrixSemesterFilter === 'Genap'
        ? genapTargetJp
        : yearEffectiveTargetForMatrix;

  const handleCopyMatrixMarkdown = async () => {
    const lh = { ...DEFAULT_LETTERHEAD, ...user.letterhead };
    const effectiveWeeksForMd =
      matrixSemesterFilter === '1 Tahun'
        ? ganjilGrid.effectiveWeekCount + genapGrid.effectiveWeekCount
        : activeMatrixGrid.effectiveWeekCount ||
          Math.round(effectiveTargetJpForMatrix / Math.max(1, activeMatrixGrid.jpPerWeek || 6));
    const md = buildProtaMatrixMarkdown({
      schoolName: user.schoolName,
      teacherName: user.fullName,
      teacherNip: user.nip || lh.teacherNip || '-',
      headmasterName: lh.headmasterName || '-',
      headmasterNip: lh.headmasterNip || '-',
      city: lh.city || 'Lombok Utara',
      jpPerWeek: activeMatrixGrid.jpPerWeek || jpPerWeekShown || 6,
      effectiveWeeks: effectiveWeeksForMd,
      matrix: protaMatrix,
    });
    try {
      await navigator.clipboard.writeText(md);
      notify('success', 'Tabel Matriks Prota 7 Kolom (Markdown) berhasil disalin ke clipboard.');
    } catch {
      notify('error', 'Tidak dapat mengakses clipboard browser.');
    }
  };

  const updatePlan = (patch: Partial<ProtaPromesPlan>) => {
    setPlan((prev) => ({ ...prev, ...patch, updatedAt: new Date().toISOString() }));
  };

  const handleManualSave = async () => {
    try {
      const updated = { ...plan, updatedAt: new Date().toISOString() };
      const matrixCfg = {
        mappingId: selectedMatrixDocId,
        manualTargetJp: matrixManualTargetJp,
        jpOverrides: matrixJpOverrides,
        semesterOverrides: matrixSemesterOverrides,
        atpMergeGroups: matrixAtpMergeGroups,
        matrixSemesterFilter,
      };
      localStorage.setItem(storageKey, JSON.stringify(updated));
      localStorage.setItem(matrixCfgKey, JSON.stringify(matrixCfg));
      setPlan(updated);
      setLastSavedAt(updated.updatedAt);

      const cloudRes = await saveCloudProtaPromesConfig({
        user,
        academicYear: updated.academicYear,
        subject: updated.subject,
        gradeLevel: updated.gradeLevel,
        phase: updated.phase,
        matrixConfig: matrixCfg,
        promesOverrides: updated.promesOverrides || {},
        notes: updated.notes || '',
        updatedAt: updated.updatedAt,
      });

      if (cloudRes.ok) {
        notify('success', 'Prota & Prosem berhasil disimpan ke perangkat dan cloud.');
      } else {
        notify(
          'warning',
          `Disimpan di perangkat. Sinkronisasi cloud tertunda: ${cloudRes.error}`,
        );
      }
    } catch {
      notify('error', 'Gagal menyimpan Prota & Prosem.');
    }
  };

  const handleAtpSemesterChange = (overrideKey: string, nextSem: Semester, isGroup = false) => {
    setMatrixSemesterOverrides((prev) => ({ ...prev, [overrideKey]: nextSem }));
    // Clear manual Promes placement override so it auto-distributes cleanly in its new semester
    if (plan.promesOverrides[overrideKey]) {
      const nextPromesOverrides = { ...plan.promesOverrides };
      delete nextPromesOverrides[overrideKey];
      updatePlan({ promesOverrides: nextPromesOverrides });
    }
    notify(
      'info',
      isGroup
        ? `Kelompok ATP gabungan dipindahkan ke Semester ${nextSem} dan otomatis masuk ke Promes ${nextSem}.`
        : `Poin ATP dipindahkan ke Semester ${nextSem} dan otomatis masuk ke Promes ${nextSem}.`,
    );
  };

  const handleToggleAtpForMerge = (stepKey: string) => {
    setSelectedAtpForMerge((prev) =>
      prev.includes(stepKey) ? prev.filter((k) => k !== stepKey) : [...prev, stepKey],
    );
  };

  const handleConfirmMergeAtp = () => {
    if (selectedAtpForMerge.length < 2) {
      notify('warning', 'Pilih minimal 2 poin ATP yang akan digabung.');
      return;
    }
    const groupId = createSafeId('atpgrp');
    const chosenKeys = Array.from(new Set(selectedAtpForMerge));
    // Remove chosen keys from any existing merge group before creating the new group
    const cleanedGroups = matrixAtpMergeGroups
      .map((g) => ({
        ...g,
        memberKeys: g.memberKeys.filter((k) => !chosenKeys.includes(k)),
      }))
      .filter((g) => g.memberKeys.length >= 2);
    const nextGroups: ProtaAtpMergeGroup[] = [
      ...cleanedGroups,
      { id: groupId, memberKeys: chosenKeys },
    ];
    setMatrixAtpMergeGroups(nextGroups);

    const parsedJp =
      mergeTargetJpInput.trim() === ''
        ? chosenKeys.length
        : Math.max(0, Math.round(Number(mergeTargetJpInput) || 0));
    setMatrixJpOverrides((prev) => ({ ...prev, [groupId]: parsedJp }));

    // Clear stale Promes overrides for merged member keys
    const nextPromesOverrides = { ...plan.promesOverrides };
    let changedPromes = false;
    chosenKeys.forEach((k) => {
      if (nextPromesOverrides[k]) {
        delete nextPromesOverrides[k];
        changedPromes = true;
      }
    });
    if (changedPromes) updatePlan({ promesOverrides: nextPromesOverrides });

    setSelectedAtpForMerge([]);
    setMergeTargetJpInput('');
    setMergeMode(false);
    notify(
      'success',
      `${chosenKeys.length} poin ATP berhasil digabung menjadi 1 alokasi (${parsedJp} JP).`,
    );
  };

  const handleUnmergeAtpGroup = (groupId: string) => {
    const target = matrixAtpMergeGroups.find((g) => g.id === groupId);
    setMatrixAtpMergeGroups((prev) => prev.filter((g) => g.id !== groupId));
    setMatrixJpOverrides((prev) => {
      const next = { ...prev };
      delete next[groupId];
      return next;
    });
    setMatrixSemesterOverrides((prev) => {
      const next = { ...prev };
      delete next[groupId];
      return next;
    });
    if (plan.promesOverrides[groupId]) {
      const nextPromes = { ...plan.promesOverrides };
      delete nextPromes[groupId];
      updatePlan({ promesOverrides: nextPromes });
    }
    notify(
      'info',
      `Gabungan ${target?.memberKeys.length || ''} ATP berhasil dipisahkan kembali menjadi alokasi masing-masing.`.replace(/\s+/g, ' '),
    );
  };

  const handlePromesCellChange = (
    itemId: string,
    weekId: string,
    rawVal: string,
    currentDist: PromesDistributionResult,
  ) => {
    const val = rawVal.trim() === '' ? 0 : Math.max(0, Math.round(Number(rawVal) || 0));
    const baseRow = { ...(currentDist.matrix[itemId] || {}) };
    if (val > 0) {
      baseRow[weekId] = val;
    } else {
      delete baseRow[weekId];
    }
    updatePlan({
      promesOverrides: {
        ...plan.promesOverrides,
        [itemId]: baseRow,
      },
    });
  };

  const handleResetPromesManual = (sem: Semester) => {
    const nextOverrides = { ...plan.promesOverrides };
    const targetItems = sem === 'Ganjil' ? ganjilItems : genapItems;
    targetItems.forEach((i) => {
      delete nextOverrides[i.id];
    });
    updatePlan({ promesOverrides: nextOverrides });
    notify('info', `Distribusi manual Promes Semester ${sem} direset ke otomatis berurutan.`);
  };

  const handleCopyMarkdown = async () => {
    const md = buildProtaPromesMarkdown({
      schoolName: user.schoolName,
      subject: plan.subject,
      gradeLevel: plan.gradeLevel,
      phase: plan.phase,
      academicYear: plan.academicYear,
      semesterScope,
      items: allMatrixProtaItems,
      ganjilGrid,
      genapGrid,
      ganjilDist,
      genapDist,
      notes: plan.notes,
    });
    try {
      await navigator.clipboard.writeText(md);
      notify('success', 'Tabel Prota & Promes (Markdown) berhasil disalin ke clipboard.');
    } catch {
      notify('error', 'Tidak dapat mengakses clipboard browser.');
    }
  };

  const handleExportExcel = async () => {
    setIsExporting(true);
    try {
      await exportProtaPromesExcel({
        schoolName: user.schoolName,
        subject: plan.subject,
        gradeLevel: plan.gradeLevel,
        phase: plan.phase,
        academicYear: plan.academicYear,
        semesterScope,
        items: allMatrixProtaItems,
        ganjilGrid,
        genapGrid,
        ganjilDist,
        genapDist,
      });
      notify('success', 'File Excel Prota & Promes (.xlsx) berhasil diunduh.');
    } catch (err) {
      notify(
        'error',
        `Gagal mengekspor Excel: ${err instanceof Error ? err.message : 'Kesalahan tidak diketahui'}`,
      );
    } finally {
      setIsExporting(false);
    }
  };

  const allAssumptions = useMemo(() => {
    const list: string[] = [];
    if (semesterScope === 'Ganjil' || semesterScope === 'Keduanya') {
      list.push(...ganjilGrid.assumptions);
    }
    if (semesterScope === 'Genap' || semesterScope === 'Keduanya') {
      list.push(...genapGrid.assumptions);
    }
    if (allMatrixProtaItems.length === 0) {
      list.push(
        'Belum ada poin ATP dari tab CP, TP & ATP. Buat dokumen CP–TP–ATP terlebih dahulu agar otomatis tampil di Matriks Prota dan Promes.',
      );
    }
    return Array.from(new Set(list));
  }, [semesterScope, ganjilGrid.assumptions, genapGrid.assumptions, allMatrixProtaItems.length]);

  const renderPromesMatrix = (
    sem: Semester,
    semItems: ProtaItem[],
    grid: PromesWeekGridResult,
    dist: PromesDistributionResult,
  ) => {
    const isSynced =
      dist.isExactWithProta &&
      (grid.effectiveJpQuota === 0 || dist.isExactWithRpe) &&
      dist.overCapacityWeeks.length === 0;

    const usedCodes = new Set<Exclude<PromesAgendaCode, ''>>();
    grid.weeks.forEach((w) => {
      if (!w.isEffective && w.agendaCode) usedCodes.add(w.agendaCode);
    });

    return (
      <div
        key={`promes_${sem}`}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                Bagian B: Program Semester (Promes) — {sem}
              </h3>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                  isSynced && semItems.length > 0
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                    : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                }`}
              >
                {isSynced && semItems.length > 0 ? (
                  <>
                    <CheckCircle2 className="w-3 h-3" />
                    Sinkron 100%
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3 h-3" />
                    Perlu Cek Kuota
                  </>
                )}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {grid.effectiveWeekCount} minggu efektif · {grid.ineffectiveWeekCount} minggu tidak efektif · Kuota RPE{' '}
              <strong className="text-slate-800 dark:text-slate-200">{grid.effectiveJpQuota} JP</strong> (maks {grid.jpPerWeek} JP/minggu).
            </p>
          </div>
          {dist.hasManualOverrides && (
            <button
              type="button"
              onClick={() => handleResetPromesManual(sem)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Otomatis
            </button>
          )}
        </div>

        {/* Matrix table */}
        {semItems.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Belum ada poin ATP untuk Semester {sem}. Atur kolom <strong>Semester</strong> pada{' '}
            <strong>Matriks Program Tahunan (Prota)</strong> di atas agar otomatis masuk ke Promes {sem}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-20 bg-slate-900 border border-slate-700 px-2 py-2 w-10 text-center font-semibold"
                  >
                    No
                  </th>
                  <th
                    rowSpan={2}
                    className="sticky left-10 z-20 bg-slate-900 border border-slate-700 px-3 py-2 min-w-[290px] max-w-[380px] text-left font-semibold"
                  >
                    Alur Tujuan Pembelajaran (ATP)
                  </th>
                  <th
                    rowSpan={2}
                    className="border border-slate-700 px-2 py-2 w-16 text-center font-semibold"
                  >
                    Alokasi
                    <br />
                    (JP)
                  </th>
                  {grid.months.map((m) => (
                    <th
                      key={m.monthKey}
                      colSpan={m.weeks.length}
                      className="border border-slate-700 px-1 py-1.5 text-center font-bold tracking-wide text-[11px]"
                    >
                      {m.shortMonth.toUpperCase()}
                    </th>
                  ))}
                  <th
                    rowSpan={2}
                    className="border border-slate-700 px-2 py-2 w-14 text-center font-semibold bg-slate-800"
                  >
                    Jml
                  </th>
                </tr>
                <tr className="bg-slate-800 text-slate-100">
                  {grid.weeks.map((w) => {
                    const tooltip = !w.isEffective
                      ? `${w.monthLabel} M${w.weekIndexInMonth}: ${w.agendaCode} — ${w.agendaTitle}`
                      : w.shortHolidayTitles.length > 0
                        ? `${w.monthLabel} M${w.weekIndexInMonth} (Efektif, libur singkat: ${w.shortHolidayTitles.join(', ')})`
                        : `${w.monthLabel} M${w.weekIndexInMonth} (Minggu Efektif)`;
                    return (
                      <th
                        key={w.id}
                        title={tooltip}
                        className={`border border-slate-700 px-1 py-1 w-11 min-w-[42px] text-center text-[10px] font-semibold ${
                          !w.isEffective
                            ? 'bg-rose-900/60 text-rose-100'
                            : w.shortHolidayTitles.length > 0
                              ? 'bg-amber-900/50 text-amber-100'
                              : ''
                        }`}
                      >
                        M{w.weekIndexInMonth}
                        {w.shortHolidayTitles.length > 0 && w.isEffective && (
                          <span className="ml-0.5 text-amber-300">*</span>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {semItems.map((item, idx) => {
                  const rowSum = dist.rowTotals[item.id] || 0;
                  const rowMismatch = rowSum !== (item.jp || 0);
                  return (
                    <tr
                      key={item.id}
                      className={
                        item.isAssessment
                          ? 'bg-amber-50/40 dark:bg-amber-950/15'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }
                    >
                      <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-2 text-center tabular-nums text-slate-600 dark:text-slate-300">
                        {idx + 1}
                      </td>
                      <td className="sticky left-10 z-10 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 min-w-[290px] max-w-[380px] align-top">
                        <div className="text-[10.5px] font-semibold text-indigo-700 dark:text-indigo-300 mb-0.5 leading-tight">
                          {item.code || `ATP ${idx + 1}`}
                        </div>
                        <div className="text-xs text-slate-800 dark:text-slate-100 whitespace-normal leading-snug">
                          {item.atpDescription || item.materialScope || '-'}
                        </div>
                      </td>
                      <td className="border border-slate-200 dark:border-slate-700 px-2 py-2 text-center font-bold tabular-nums text-slate-800 dark:text-slate-100 bg-slate-50/70 dark:bg-slate-800/40">
                        {item.jp}
                      </td>
                      {grid.weeks.map((w) => {
                        if (!w.isEffective) {
                          const code = w.agendaCode || 'LBR';
                          const meta = AGENDA_CODE_META[code];
                          return (
                            <td
                              key={w.id}
                              title={`${w.monthLabel} M${w.weekIndexInMonth}: ${w.agendaTitle || meta.label}`}
                              className={`border border-slate-200 dark:border-slate-700 px-0.5 py-1 text-center font-bold text-[9px] select-none ${meta.cellClass}`}
                            >
                              {code}
                            </td>
                          );
                        }
                        const cellVal = dist.matrix[item.id]?.[w.id] || 0;
                        return (
                          <td
                            key={w.id}
                            className="border border-slate-200 dark:border-slate-700 p-0 text-center"
                          >
                            <input
                              type="number"
                              min={0}
                              max={Math.max(20, grid.jpPerWeek + 4)}
                              value={cellVal > 0 ? cellVal : ''}
                              onChange={(e) =>
                                handlePromesCellChange(item.id, w.id, e.target.value, dist)
                              }
                              aria-label={`${item.code} ${w.shortCode}`}
                              className={`w-full h-9 text-center text-xs tabular-nums bg-transparent focus:outline-none focus:bg-indigo-50 dark:focus:bg-indigo-950/50 focus:ring-1 focus:ring-inset focus:ring-indigo-500 ${
                                cellVal > 0
                                  ? 'font-bold text-indigo-700 dark:text-indigo-300'
                                  : 'text-slate-400'
                              }`}
                            />
                          </td>
                        );
                      })}
                      <td
                        className={`border border-slate-200 dark:border-slate-700 px-2 py-2 text-center font-bold tabular-nums ${
                          rowMismatch
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                            : 'bg-emerald-50/60 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300'
                        }`}
                        title={
                          rowMismatch
                            ? `Selisih ${rowSum - item.jp} JP dari alokasi Prota (${item.jp} JP)`
                            : 'Cocok dengan Prota'
                        }
                      >
                        {rowSum}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-indigo-50/80 dark:bg-indigo-950/40 font-bold">
                  <td
                    colSpan={2}
                    className="sticky left-0 z-10 bg-indigo-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-3 py-2 text-right text-slate-800 dark:text-slate-100"
                  >
                    TOTAL JP PER MINGGU
                  </td>
                  <td className="border border-slate-300 dark:border-slate-700 px-2 py-2 text-center tabular-nums text-slate-900 dark:text-white">
                    {dist.totalProtaJp}
                  </td>
                  {grid.weeks.map((w) => {
                    if (!w.isEffective) {
                      const code = w.agendaCode || 'LBR';
                      const meta = AGENDA_CODE_META[code];
                      return (
                        <td
                          key={w.id}
                          className={`border border-slate-300 dark:border-slate-700 px-0.5 py-2 text-center text-[9px] ${meta.cellClass}`}
                        >
                          {code}
                        </td>
                      );
                    }
                    const wt = dist.weekTotals[w.id] || 0;
                    const over = grid.jpPerWeek > 0 && wt > grid.jpPerWeek;
                    return (
                      <td
                        key={w.id}
                        title={
                          over
                            ? `Melebihi batas ${grid.jpPerWeek} JP/minggu!`
                            : `Terpakai ${wt} dari ${grid.jpPerWeek} JP`
                        }
                        className={`border border-slate-300 dark:border-slate-700 px-1 py-2 text-center tabular-nums ${
                          over
                            ? 'bg-rose-200 text-rose-900 dark:bg-rose-900 dark:text-rose-100'
                            : 'text-indigo-900 dark:text-indigo-200'
                        }`}
                      >
                        {wt}
                      </td>
                    );
                  })}
                  <td
                    className={`border border-slate-300 dark:border-slate-700 px-2 py-2 text-center tabular-nums ${
                      dist.totalPromesJp === dist.totalProtaJp &&
                      (grid.effectiveJpQuota === 0 || dist.totalPromesJp === grid.effectiveJpQuota)
                        ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'
                        : 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200'
                    }`}
                  >
                    {dist.totalPromesJp}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* Legend & Quota Validation */}
        <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-2 gap-4 bg-slate-50/50 dark:bg-slate-900/50">
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Legenda / Keterangan Kode
            </div>
            {usedCodes.size === 0 ? (
              <p className="text-xs text-slate-500">
                Belum ada kode minggu tidak efektif pada semester ini.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {Array.from(usedCodes).map((code) => {
                  const meta = AGENDA_CODE_META[code];
                  return (
                    <span
                      key={code}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium ${meta.badgeClass}`}
                    >
                      <strong className="font-bold">{code}</strong>
                      <span>{meta.label}</span>
                    </span>
                  );
                })}
              </div>
            )}
            {grid.shortHolidayNotes.length > 0 && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300 pt-1">
                <strong>* Libur singkat (tetap efektif):</strong> {grid.shortHolidayNotes.join('; ')}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Validasi Kuota JP Semester {sem}
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800">
                <div className="text-[10px] text-slate-500">Kuota RPE</div>
                <div className="font-bold text-slate-900 dark:text-white tabular-nums">
                  {grid.effectiveJpQuota} JP
                </div>
              </div>
              <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800">
                <div className="text-[10px] text-slate-500">Total Prota</div>
                <div className="font-bold text-slate-900 dark:text-white tabular-nums">
                  {dist.totalProtaJp} JP
                </div>
              </div>
              <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800">
                <div className="text-[10px] text-slate-500">Total Promes</div>
                <div
                  className={`font-bold tabular-nums ${
                    isSynced && semItems.length > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {dist.totalPromesJp} JP
                </div>
              </div>
            </div>
            {dist.overCapacityWeeks.length > 0 && (
              <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                Melebihi batas {grid.jpPerWeek} JP/minggu pada:{' '}
                {dist.overCapacityWeeks.map((o) => `${o.shortCode} (${o.usedJp} JP)`).join(', ')}.
              </p>
            )}
            {dist.unallocatedItems.length > 0 && (
              <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                Ada {dist.unallocatedItems.length} TP belum cocok antara Prota dan Promes (
                {dist.unallocatedItems
                  .slice(0, 3)
                  .map((u) => `${u.code}: ${u.distributedJp}/${u.targetJp} JP`)
                  .join(', ')}
                ).
              </p>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Action Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Program Tahunan (Prota) & Program Semester (Promes)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sinkron otomatis dengan Rincian Pekan Efektif (RPE) dan Kalender Pendidikan sekolah.
            {lastSavedAt ? ` · Disimpan ${lastSavedAt.slice(11, 16)}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800">
            {(['Ganjil', 'Genap', '1 Tahun'] as ProtaSemesterFilter[]).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => handleSelectSemesterFilter(opt)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  matrixSemesterFilter === opt
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
          >
            <ClipboardCopy className="w-3.5 h-3.5" />
            Salin Markdown
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={isExporting}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-60"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {isExporting ? 'Mengekspor...' : 'Ekspor Excel'}
          </button>

          <button
            type="button"
            onClick={handleManualSave}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer shadow-xs"
          >
            <Save className="w-3.5 h-3.5" />
            Simpan
          </button>
        </div>
      </div>

      {/* Assumptions & Missing Data Warnings */}
      {allAssumptions.length > 0 && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Catatan Sinkronisasi & Data Pendukung
          </div>
          <ul className="list-disc pl-5 text-xs text-amber-800 dark:text-amber-200 space-y-1">
            {allAssumptions.map((msg, i) => (
              <li key={i}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 1. Identitas Administrasi */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <h3 className="font-display font-bold text-sm uppercase tracking-wider text-slate-500 dark:text-slate-400">
          1. Identitas Administrasi & Kuota JP (dari Minggu Efektif)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Satuan Pendidikan
            </label>
            <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold text-slate-800 dark:text-slate-100 truncate">
              {user.schoolName}
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Mata Pelajaran
            </label>
            <input
              type="text"
              value={plan.subject}
              onChange={(e) => updatePlan({ subject: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Kelas
            </label>
            <input
              type="text"
              value={plan.gradeLevel}
              onChange={(e) => updatePlan({ gradeLevel: e.target.value })}
              placeholder="Contoh: Kelas VII"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Fase
            </label>
            <input
              type="text"
              value={plan.phase}
              onChange={(e) => updatePlan({ phase: e.target.value })}
              placeholder="D"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Tahun Ajaran
            </label>
            <input
              type="text"
              value={plan.academicYear}
              onChange={(e) => updatePlan({ academicYear: e.target.value })}
              placeholder="2026/2027"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        {/* Synced KPI cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <div className="text-[11px] text-slate-500 font-medium">Alokasi JP / Minggu</div>
            {ganjilRpe || genapRpe ? (
              <div className="mt-1 text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                {jpPerWeekShown} JP
              </div>
            ) : (
              <div className="mt-1 flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={fallbackJpPerWeek}
                  onChange={(e) => setFallbackJpPerWeek(Math.max(0, Number(e.target.value) || 0))}
                  className="w-16 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm font-bold tabular-nums"
                />
                <span className="text-[11px] text-slate-500">JP (sementara)</span>
              </div>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900">
            <div className="text-[11px] text-indigo-700 dark:text-indigo-300 font-medium">
              Kuota RPE Ganjil
            </div>
            <div className="mt-1 text-lg font-bold text-indigo-900 dark:text-indigo-100 tabular-nums">
              {ganjilGrid.effectiveWeekCount} Mg / {ganjilGrid.effectiveJpQuota} JP
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
            <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
              Kuota RPE Genap
            </div>
            <div className="mt-1 text-lg font-bold text-emerald-900 dark:text-emerald-100 tabular-nums">
              {genapGrid.effectiveWeekCount} Mg / {genapGrid.effectiveJpQuota} JP
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <div className="text-[11px] text-slate-500 font-medium">Total Prota 1 Tahun</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                {yearTotalJp} JP
              </span>
              <span className="text-[11px] text-slate-500 tabular-nums">
                / {yearQuotaJp} JP
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Matriks Program Tahunan (Prota) — 7 Kolom Resmi (termasuk SEMESTER per poin ATP) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                Matriks Program Tahunan (Prota)
              </h3>
              {protaMatrix.rows.length > 0 && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                    protaMatrix.isExactMatch
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                      : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                  }`}
                >
                  {protaMatrix.isExactMatch ? (
                    <>
                      <CheckCircle2 className="w-3 h-3" />
                      Cocok 100% ({protaMatrix.grandTotalJp} JP)
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3 h-3" />
                      {protaMatrix.grandTotalJp} / {protaMatrix.targetTotalJp} JP
                    </>
                  )}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Menampilkan tepat <strong>{protaMatrix.rows.length} baris</strong> ({protaMatrix.totalAtpCount} poin ATP) mengikuti halaman <strong>CP, TP &amp; ATP</strong>, ditambah kolom <strong>Alokasi Waktu (JP)</strong> dan <strong>Semester</strong>. Perubahan semester otomatis memindahkan baris ATP ke Promes yang sesuai.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={matrixSemesterFilter}
              onChange={(e) => handleSelectSemesterFilter(e.target.value as ProtaSemesterFilter)}
              aria-label="Filter semester Matriks Program Tahunan"
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              <option value="Ganjil">Ganjil</option>
              <option value="Genap">Genap</option>
              <option value="1 Tahun">1 Tahun</option>
            </select>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs">
              <span className="text-slate-500 font-medium">Target JP:</span>
              <input
                type="number"
                min={0}
                max={400}
                value={matrixManualTargetJp > 0 ? matrixManualTargetJp : effectiveTargetJpForMatrix}
                onChange={(e) => {
                  setMatrixManualTargetJp(Math.max(0, Math.round(Number(e.target.value) || 0)));
                  setMatrixJpOverrides({});
                }}
                className="w-14 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-center font-bold tabular-nums"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setMergeMode((v) => !v);
                setSelectedAtpForMerge([]);
                setMergeTargetJpInput('');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                mergeMode
                  ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                  : 'border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              {mergeMode ? 'Mode Gabung Aktif' : 'Gabung ATP'}
            </button>
            {(Object.keys(matrixJpOverrides).length > 0 ||
              Object.keys(matrixSemesterOverrides).length > 0 ||
              matrixAtpMergeGroups.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setMatrixJpOverrides({});
                  setMatrixSemesterOverrides({});
                  setMatrixAtpMergeGroups([]);
                  setMatrixManualTargetJp(0);
                  setMergeMode(false);
                  setSelectedAtpForMerge([]);
                  notify('info', 'Alokasi JP, gabungan ATP, dan pembagian semester direset ke pengaturan awal.');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Otomatis
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyMatrixMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer"
            >
              <ClipboardCopy className="w-3.5 h-3.5" />
              Salin Markdown
            </button>
          </div>
        </div>

        {/* Merge Mode Action Bar */}
        {mergeMode && (
          <div className="px-4 sm:px-5 py-3 bg-indigo-50/90 dark:bg-indigo-950/40 border-b border-indigo-200 dark:border-indigo-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-indigo-900 dark:text-indigo-200">
              <Link2 className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <span>
                Centang <strong>2 atau lebih poin ATP</strong> pada tabel di bawah untuk digabung dalam 1 alokasi waktu yang sama.
              </span>
              <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white font-bold tabular-nums text-[11px]">
                {selectedAtpForMerge.length} dipilih
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-xs">
                <span className="text-slate-600 dark:text-slate-300 font-medium">Total JP Gabungan:</span>
                <input
                  type="number"
                  min={0}
                  max={60}
                  placeholder={selectedAtpForMerge.length >= 2 ? String(selectedAtpForMerge.length) : '3'}
                  value={mergeTargetJpInput}
                  onChange={(e) => setMergeTargetJpInput(e.target.value)}
                  className="w-12 px-1 py-0.5 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-center font-bold tabular-nums"
                />
                <span className="text-slate-500">JP</span>
              </div>
              <button
                type="button"
                disabled={selectedAtpForMerge.length < 2}
                onClick={handleConfirmMergeAtp}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold cursor-pointer shadow-xs"
              >
                <Link2 className="w-3.5 h-3.5" />
                Gabungkan ({selectedAtpForMerge.length} ATP)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMergeMode(false);
                  setSelectedAtpForMerge([]);
                  setMergeTargetJpInput('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Batal
              </button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-900 text-white">
                <th className="border border-slate-700 px-2.5 py-2.5 w-[10%] text-center font-bold">ELEMEN</th>
                <th className="border border-slate-700 px-2.5 py-2.5 w-[16%] text-center font-bold">CP</th>
                <th className="border border-slate-700 px-2.5 py-2.5 w-[12%] text-center font-bold">MATERI ESENSIAL</th>
                <th className="border border-slate-700 px-2.5 py-2.5 w-[17%] text-center font-bold">TP</th>
                <th className="border border-slate-700 px-2.5 py-2.5 w-[24%] text-center font-bold">ATP</th>
                <th className="border border-slate-700 px-2 py-2.5 w-[11%] text-center font-bold">ALOKASI WAKTU (JP)</th>
                <th className="border border-slate-700 px-2 py-2.5 w-[10%] text-center font-bold">SEMESTER</th>
              </tr>
            </thead>
            <tbody>
              {protaMatrix.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="border border-slate-200 dark:border-slate-700 px-4 py-12 text-center text-slate-500 dark:text-slate-400"
                  >
                    {matrixSemesterFilter === '1 Tahun'
                      ? 'Belum ada data CP–TP–ATP yang tersedia untuk disusun menjadi Matriks Program Tahunan.'
                      : `Belum ada data Matriks Program Tahunan untuk Semester ${matrixSemesterFilter}.`}
                  </td>
                </tr>
              ) : (
                protaMatrix.rows.map((row) => (
                  <tr key={row.key} className="align-top hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="border border-slate-200 dark:border-slate-700 px-2.5 py-2 font-bold text-slate-900 dark:text-white">
                      {row.element}
                    </td>
                    <td className="border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                      {row.cpText}
                    </td>
                    <td className="border border-slate-200 dark:border-slate-700 px-2.5 py-2 font-semibold text-slate-800 dark:text-slate-200">
                      {row.materialNames.length > 0 ? row.materialNames.join(', ') : '-'}
                    </td>
                    <td className="border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-slate-700 dark:text-slate-300">
                      {row.tpTexts.length > 0 ? (
                        <ul className="list-disc pl-4 space-y-1">
                          {row.tpTexts.map((txt, i) => (
                            <li key={i}>{txt}</li>
                          ))}
                        </ul>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-slate-700 dark:text-slate-300">
                      {row.atpSteps.length > 0 ? (
                        <div className="space-y-2">
                          {row.atpSteps.map((st) => {
                            const isChecked = selectedAtpForMerge.includes(st.key);
                            const isMerged = Boolean(st.mergeGroupId && (st.mergedCount || 0) > 1);
                            return (
                              <div
                                key={st.key}
                                className={`flex items-start gap-2 rounded-lg px-1.5 py-1 transition-colors ${
                                  isChecked
                                    ? 'bg-indigo-100/80 dark:bg-indigo-900/50 ring-1 ring-indigo-400'
                                    : isMerged
                                      ? 'bg-indigo-50/70 dark:bg-indigo-950/30 border-l-2 border-indigo-500'
                                      : ''
                                }`}
                              >
                                {mergeMode && !isMerged ? (
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => handleToggleAtpForMerge(st.key)}
                                    aria-label={`Pilih ATP ${row.element} nomor ${st.number} untuk digabung`}
                                    className="mt-0.5 h-3.5 w-3.5 accent-indigo-600 rounded cursor-pointer shrink-0"
                                  />
                                ) : null}
                                <div className="flex-1 leading-snug">
                                  <span className="font-semibold text-slate-600 dark:text-slate-300 mr-1">
                                    {st.number}.
                                  </span>
                                  <span>{st.text}</span>
                                  {isMerged && st.isMergePrimary && (
                                    <span className="ml-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-200 text-[10px] font-bold align-middle">
                                      <Link2 className="w-2.5 h-2.5" />
                                      Gabung ATP {st.mergedLabel}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="border border-slate-200 dark:border-slate-700 px-2 py-2 bg-indigo-50/30 dark:bg-indigo-950/15">
                      {row.atpSteps.length > 0 ? (
                        <div className="space-y-1.5">
                          {row.atpSteps.map((st) => {
                            const isMerged = Boolean(st.mergeGroupId && (st.mergedCount || 0) > 1);
                            if (isMerged && st.isMergePrimary === false) {
                              return (
                                <div
                                  key={st.key}
                                  className="flex items-center justify-center text-[10px] italic text-indigo-600/80 dark:text-indigo-300/80 h-6"
                                >
                                  ↳ ikut ATP {st.mergedNumbers?.[0]}
                                </div>
                              );
                            }
                            const overrideKey = isMerged ? st.mergeGroupId! : st.key;
                            return (
                              <div key={st.key} className="space-y-1">
                                <div className="flex items-center justify-between gap-1 text-[11px] min-h-6">
                                  <span
                                    className={`font-semibold ${
                                      isMerged
                                        ? 'text-indigo-700 dark:text-indigo-300 text-[10px]'
                                        : 'text-slate-500'
                                    }`}
                                    title={isMerged ? `Gabungan ATP ${st.mergedLabel}` : undefined}
                                  >
                                    {isMerged ? `${st.mergedLabel}:` : `${st.number}.`}
                                  </span>
                                  <input
                                    type="number"
                                    min={0}
                                    max={60}
                                    value={st.jp}
                                    onChange={(e) => {
                                      const v = Math.max(0, Math.round(Number(e.target.value) || 0));
                                      setMatrixJpOverrides((prev) => ({ ...prev, [overrideKey]: v }));
                                    }}
                                    title={
                                      isMerged
                                        ? `Alokasi gabungan untuk ATP ${st.mergedLabel} (${st.mergedCount} ATP)`
                                        : `${st.tierLabel} (bobot ${st.weight})`
                                    }
                                    className={`w-12 px-1 py-0.5 rounded border text-center font-bold tabular-nums ${
                                      isMerged
                                        ? 'border-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200'
                                        : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300'
                                    }`}
                                  />
                                  <span className="text-slate-500">JP</span>
                                </div>
                                {isMerged && (
                                  <button
                                    type="button"
                                    onClick={() => handleUnmergeAtpGroup(st.mergeGroupId!)}
                                    className="w-full inline-flex items-center justify-center gap-1 px-1.5 py-0.5 rounded border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 cursor-pointer"
                                    title="Pisahkan gabungan ATP ini"
                                  >
                                    <Unlink className="w-2.5 h-2.5" />
                                    Pisahkan
                                  </button>
                                )}
                              </div>
                            );
                          })}
                          <div className="pt-1 border-t border-slate-200 dark:border-slate-700 text-center font-bold text-slate-800 dark:text-slate-100 tabular-nums text-[11px]">
                            Subtotal: {row.rowTotalJp} JP
                          </div>
                        </div>
                      ) : (
                        <div className="text-center text-slate-400">-</div>
                      )}
                    </td>
                    <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-2 bg-emerald-50/20 dark:bg-emerald-950/10">
                      {row.atpSteps.length > 0 ? (
                        <div className="space-y-1.5">
                          {row.atpSteps.map((st) => {
                            const isMerged = Boolean(st.mergeGroupId && (st.mergedCount || 0) > 1);
                            if (isMerged && st.isMergePrimary === false) {
                              return (
                                <div
                                  key={st.key}
                                  className="flex items-center justify-center text-[10px] italic text-emerald-700/75 dark:text-emerald-300/75 h-6"
                                >
                                  ↳ ikut ATP {st.mergedNumbers?.[0]}
                                </div>
                              );
                            }
                            const overrideKey = isMerged ? st.mergeGroupId! : st.key;
                            return (
                              <div key={st.key} className="flex items-center gap-1 min-h-6">
                                <span className="text-[10px] text-slate-500 font-medium whitespace-nowrap">
                                  {isMerged ? `${st.mergedLabel}:` : `${st.number}.`}
                                </span>
                                <select
                                  value={st.semester}
                                  onChange={(e) =>
                                    handleAtpSemesterChange(
                                      overrideKey,
                                      e.target.value as Semester,
                                      isMerged,
                                    )
                                  }
                                  aria-label={`Semester ATP ${row.element} ${isMerged ? st.mergedLabel : st.number}`}
                                  className={`w-full px-1 py-0.5 rounded border text-[11px] font-semibold focus:outline-none focus:ring-1 focus:ring-indigo-500 ${
                                    st.semester === 'Ganjil'
                                      ? 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200'
                                      : 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200'
                                  }`}
                                >
                                  <option value="Ganjil">Ganjil</option>
                                  <option value="Genap">Genap</option>
                                </select>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="text-center text-slate-400">-</div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {protaMatrix.rows.length > 0 && (
              <tfoot>
                <tr className="bg-indigo-100/80 dark:bg-indigo-950/50 font-bold text-sm">
                  <td
                    colSpan={5}
                    className="border border-slate-300 dark:border-slate-700 px-3 py-2.5 text-right text-slate-900 dark:text-white"
                  >
                    TOTAL ALOKASI WAKTU (JP) — {protaMatrix.totalAtpCount} poin ATP
                    {protaMatrix.targetTotalJp > 0 && (
                      <span className="ml-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        {protaMatrix.isExactMatch
                          ? '(Cocok 100% dengan Total JP Efektif)'
                          : `(Target: ${protaMatrix.targetTotalJp} JP)`}
                      </span>
                    )}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-700 px-2 py-2.5 text-center tabular-nums text-indigo-950 dark:text-indigo-100">
                    {protaMatrix.grandTotalJp} JP
                  </td>
                  <td className="border border-slate-300 dark:border-slate-700 px-1.5 py-2 text-center text-[10px] leading-tight text-slate-700 dark:text-slate-200">
                    <div>Gj: {protaMatrix.ganjilTotalJp}</div>
                    <div>Gn: {protaMatrix.genapTotalJp}</div>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* 3. Bagian B: Program Semester (Promes) */}
      {(semesterScope === 'Ganjil' || semesterScope === 'Keduanya') &&
        renderPromesMatrix('Ganjil', ganjilItems, ganjilGrid, ganjilDist)}

      {(semesterScope === 'Genap' || semesterScope === 'Keduanya') &&
        renderPromesMatrix('Genap', genapItems, genapGrid, genapDist)}

      {/* Catatan Guru */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-2">
        <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
          Catatan Penyusunan Prota & Promes
        </label>
        <textarea
          rows={2}
          value={plan.notes || ''}
          onChange={(e) => updatePlan({ notes: e.target.value })}
          placeholder="Contoh: Cadangkan 1 minggu sebelum ASTS untuk pengayaan & asesmen sumatif lingkup materi."
          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>
    </div>
  );
}
