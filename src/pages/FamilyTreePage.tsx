import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import {
  ChevronDown,
  ChevronRight,
  GitBranch,
  List,
  Lock,
  Maximize2,
  RotateCcw,
  Search,
  Sparkles,
  Trees,
  UserPlus,
} from 'lucide-react';
import { ProfilePortrait } from '../components/PersonAvatar';
import { PersonDetailModal } from '../components/PersonDetailModal';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { apiFetch } from '../lib/api';
import type {
  BranchDTO,
  LineageResult,
  PersonDTO,
  PersonRelatives,
  RelationshipRecord,
} from '../types/family';

interface TreeApiResponse {
  persons: PersonDTO[];
  relationships: RelationshipRecord[];
  branches: BranchDTO[];
  relativesByPerson: Record<string, PersonRelatives>;
  lineage: LineageResult | null;
}

interface PersonNodeData extends Record<string, unknown> {
  person: PersonDTO;
  isSelected: boolean;
  isAncestor: boolean;
  isDescendant: boolean;
  isDimmed: boolean;
  hasChildren: boolean;
  isCollapsed: boolean;
  onToggleCollapse: (id: string) => void;
  onSelect: (id: string) => void;
}

function PersonTreeNode({ data }: NodeProps<Node<PersonNodeData>>) {
  const {
    person,
    isSelected,
    isAncestor,
    isDescendant,
    isDimmed,
    hasChildren,
    isCollapsed,
    onToggleCollapse,
    onSelect,
  } = data;

  // Outline style reflects historical information confidence (never confused with living status)
  let borderStyle = 'border-solid border-emerald-700/70 dark:border-emerald-400/70';
  if (person.confidenceLevel === 'oral_history') {
    borderStyle = 'border-dashed border-amber-600/80 dark:border-amber-400/80';
  } else if (person.confidenceLevel === 'unverified' || person.confidenceLevel === 'unknown') {
    borderStyle = 'border-dotted border-stone-500/80 dark:border-stone-400/80';
  }

  let highlightRing = '';
  if (isSelected) {
    highlightRing = 'ring-4 ring-[#C59B43] shadow-xl scale-[1.03]';
  } else if (isAncestor) {
    highlightRing = 'ring-3 ring-[#C59B43]/75 shadow-md';
  } else if (isDescendant) {
    highlightRing = 'ring-3 ring-[#6E8F76] shadow-md';
  }

  return (
    <div
      onClick={() => onSelect(person.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(person.id);
        }
      }}
      className={`w-[235px] rounded-2xl border-2 bg-[var(--bg-surface)] px-3.5 py-3 transition-all duration-200 cursor-pointer select-none ${borderStyle} ${highlightRing} ${
        isDimmed ? 'opacity-35' : 'opacity-100 hover:-translate-y-0.5 hover:shadow-lg'
      }`}
    >
      <Handle type="target" position={Position.Top} className="!bg-[#6E8F76] !w-2.5 !h-2.5" />
      <Handle type="source" position={Position.Bottom} className="!bg-[#6E8F76] !w-2.5 !h-2.5" />

      <div className="flex items-center gap-3">
        <div className="relative shrink-0">
          <ProfilePortrait
            fullName={person.fullName}
            photoUrl={person.photoUrl}
            thumbUrl={person.thumbUrl}
            avatarConfig={person.avatarConfig}
            size={52}
            className="border border-[var(--border-warm)]"
          />
          {person.isLiving && (
            <span
              title="Living family member"
              aria-label="Living family member"
              className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-green-600 border-2 border-[var(--bg-surface)]"
            />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 mb-0.5">
            <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--bg-muted)] text-[var(--text-secondary)]">
              Gen {person.generation}
            </span>
            {person.isSample && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#C59B43]/25 text-[#7B5912] dark:text-[#E5BE67]">
                SAMPLE
              </span>
            )}
          </div>
          <p className="font-serif-heritage text-base font-bold leading-tight truncate text-[var(--text-primary)]">
            {person.fullName}
          </p>
          <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
            {person.birthYear
              ? `${person.birthDateApprox ? 'c. ' : ''}${person.birthYear}${
                  !person.isLiving && person.deathYear ? `–${person.deathYear}` : ''
                }`
              : 'Dates unknown'}
          </p>
        </div>
      </div>

      {hasChildren && (
        <div className="mt-2 pt-2 border-t border-[var(--border-warm)] flex justify-between items-center">
          <span className="text-[11px] text-[var(--text-secondary)] truncate">
            {person.branchName || 'Family branch'}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCollapse(person.id);
            }}
            className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-[var(--bg-muted)] hover:bg-[var(--border-warm)] inline-flex items-center gap-1 cursor-pointer"
          >
            {isCollapsed ? (
              <>
                <ChevronRight className="w-3 h-3" />
                Expand
              </>
            ) : (
              <>
                <ChevronDown className="w-3 h-3" />
                Collapse
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}

const nodeTypes = {
  personNode: PersonTreeNode,
};

function computeTreeLayout(
  persons: PersonDTO[],
  relationships: RelationshipRecord[],
  collapsedIds: Set<string>,
  branchFilter: string
) {
  const personMap = new Map(persons.map((p) => [p.id, p]));
  const childrenOf = new Map<string, string[]>();
  const parentsOf = new Map<string, string[]>();
  const spousesOf = new Map<string, string[]>();

  for (const p of persons) {
    childrenOf.set(p.id, []);
    parentsOf.set(p.id, []);
    spousesOf.set(p.id, []);
  }

  for (const rel of relationships) {
    if (rel.relationship_type === 'parent_child') {
      childrenOf.get(rel.person_a_id)?.push(rel.person_b_id);
      parentsOf.get(rel.person_b_id)?.push(rel.person_a_id);
    } else if (rel.relationship_type === 'spouse') {
      spousesOf.get(rel.person_a_id)?.push(rel.person_b_id);
      spousesOf.get(rel.person_b_id)?.push(rel.person_a_id);
    }
  }

  // Hide descendants of collapsed nodes (unless they have another visible non-collapsed parent)
  const hiddenIds = new Set<string>();
  const queue = Array.from(collapsedIds);
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const childId of childrenOf.get(curr) || []) {
      const visibleParents = (parentsOf.get(childId) || []).filter(
        (pid) => !collapsedIds.has(pid) && !hiddenIds.has(pid)
      );
      if (visibleParents.length === 0 && !hiddenIds.has(childId)) {
        hiddenIds.add(childId);
        queue.push(childId);
      }
    }
  }

  const visiblePersons = persons.filter((p) => {
    if (hiddenIds.has(p.id)) return false;
    if (branchFilter && p.branchId !== branchFilter) return false;
    return true;
  });

  const visibleSet = new Set(visiblePersons.map((p) => p.id));

  // Group by generation and sort spouses adjacent to each other
  const byGen = new Map<number, PersonDTO[]>();
  for (const p of visiblePersons) {
    const list = byGen.get(p.generation) || [];
    list.push(p);
    byGen.set(p.generation, list);
  }

  const orderedByGen = new Map<number, PersonDTO[]>();
  const maxGen = visiblePersons.length ? Math.max(...visiblePersons.map((p) => p.generation)) : 1;

  const avgX = new Map<string, number>();

  for (let gen = 1; gen <= maxGen; gen++) {
    const rawList = byGen.get(gen) || [];
    // Sort by parent's X (if available) then birthYear then name
    rawList.sort((a, b) => {
      const aParents = (parentsOf.get(a.id) || []).filter((pid) => avgX.has(pid));
      const bParents = (parentsOf.get(b.id) || []).filter((pid) => avgX.has(pid));
      const ax = aParents.length
        ? aParents.reduce((s, pid) => s + (avgX.get(pid) || 0), 0) / aParents.length
        : 0;
      const bx = bParents.length
        ? bParents.reduce((s, pid) => s + (avgX.get(pid) || 0), 0) / bParents.length
        : 0;
      if (ax !== bx) return ax - bx;
      return (a.birthYear || 9999) - (b.birthYear || 9999) || a.fullName.localeCompare(b.fullName);
    });

    // Cluster spouses right next to each other
    const placed = new Set<string>();
    const clustered: PersonDTO[] = [];
    for (const p of rawList) {
      if (placed.has(p.id)) continue;
      placed.add(p.id);
      clustered.push(p);
      for (const spId of spousesOf.get(p.id) || []) {
        const sp = personMap.get(spId);
        if (sp && sp.generation === gen && visibleSet.has(spId) && !placed.has(spId)) {
          placed.add(spId);
          clustered.push(sp);
        }
      }
    }

    orderedByGen.set(gen, clustered);
    const totalWidth = clustered.length * 285;
    const startX = -totalWidth / 2;
    clustered.forEach((p, idx) => {
      avgX.set(p.id, startX + idx * 285);
    });
  }

  return { visiblePersons, visibleSet, orderedByGen, childrenOf };
}

function FamilyTreeInner() {
  const { user } = useAuth();
  const { theme, t } = usePreferences();
  const [searchParams, setSearchParams] = useSearchParams();
  const { fitView, setCenter } = useReactFlow();

  const [snapshot, setSnapshot] = useState<TreeApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(
    searchParams.get('focus')
  );
  const [modalPersonId, setModalPersonId] = useState<string | null>(null);
  const [lineage, setLineage] = useState<LineageResult | null>(null);

  const [searchText, setSearchText] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<'canvas' | 'list'>('canvas');

  const loadTree = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const data = await apiFetch<TreeApiResponse>('/api/family/tree');
      setSnapshot(data);
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'Unable to load the family tree right now.');
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadTree(false);
  }, [loadTree]);

  useAutoRefresh(() => loadTree(true), true, 15000);

  const handleTraceLineage = useCallback(
    async (personId: string) => {
      setSelectedPersonId(personId);
      try {
        const res = await apiFetch<{ lineage: LineageResult }>(`/api/family/lineage/${personId}`);
        setLineage(res.lineage);
      } catch {
        setLineage(null);
      }
    },
    []
  );

  useEffect(() => {
    const focusParam = searchParams.get('focus');
    if (focusParam && snapshot?.persons.some((p) => p.id === focusParam)) {
      void handleTraceLineage(focusParam);
      setModalPersonId(focusParam);
    }
  }, [searchParams, snapshot, handleTraceLineage]);

  const toggleCollapse = useCallback((personId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(personId)) next.delete(personId);
      else next.add(personId);
      return next;
    });
  }, []);

  const handleNodeClick = useCallback(
    (personId: string) => {
      void handleTraceLineage(personId);
      setModalPersonId(personId);
    },
    [handleTraceLineage]
  );

  const layout = useMemo(() => {
    if (!snapshot) return null;
    return computeTreeLayout(
      snapshot.persons,
      snapshot.relationships,
      collapsedIds,
      branchFilter
    );
  }, [snapshot, collapsedIds, branchFilter]);

  const { nodes, edges } = useMemo(() => {
    if (!snapshot || !layout) return { nodes: [] as Node<PersonNodeData>[], edges: [] as Edge[] };

    const ancestorSet = new Set(lineage?.ancestorIds || []);
    const descendantSet = new Set(lineage?.descendantIds || []);
    const highlightedRelSet = new Set(lineage?.highlightedRelationshipIds || []);
    const hasLineageFocus = Boolean(lineage && selectedPersonId);

    const flowNodes: Node<PersonNodeData>[] = [];
    for (const [gen, list] of layout.orderedByGen.entries()) {
      const totalWidth = list.length * 285;
      const startX = -totalWidth / 2;
      const y = (gen - 1) * 230;

      list.forEach((p, idx) => {
        const isSelf = p.id === selectedPersonId;
        const isAnc = ancestorSet.has(p.id);
        const isDesc = descendantSet.has(p.id);
        const matchesSearch =
          searchText.trim() &&
          p.fullName.toLowerCase().includes(searchText.trim().toLowerCase());

        const isDimmed =
          (hasLineageFocus && !isSelf && !isAnc && !isDesc) ||
          (Boolean(searchText.trim()) && !matchesSearch);

        flowNodes.push({
          id: p.id,
          type: 'personNode',
          position: { x: startX + idx * 285, y },
          data: {
            person: p,
            isSelected: isSelf || Boolean(matchesSearch),
            isAncestor: isAnc,
            isDescendant: isDesc,
            isDimmed,
            hasChildren: (layout.childrenOf.get(p.id) || []).length > 0,
            isCollapsed: collapsedIds.has(p.id),
            onToggleCollapse: toggleCollapse,
            onSelect: handleNodeClick,
          },
        });
      });
    }

    const flowEdges: Edge[] = [];
    for (const rel of snapshot.relationships) {
      if (!layout.visibleSet.has(rel.person_a_id) || !layout.visibleSet.has(rel.person_b_id)) {
        continue;
      }

      if (rel.relationship_type === 'parent_child') {
        const isHighlighted = highlightedRelSet.has(rel.id);
        const isOral = rel.confidence_level === 'oral_history';
        flowEdges.push({
          id: rel.id,
          source: rel.person_a_id,
          target: rel.person_b_id,
          type: 'smoothstep',
          animated: isHighlighted,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: isHighlighted ? '#C59B43' : '#6E8F76',
          },
          style: {
            stroke: isHighlighted ? '#C59B43' : '#6E8F76',
            strokeWidth: isHighlighted ? 3 : 2,
            strokeDasharray: isOral ? '6 4' : undefined,
          },
        });
      } else if (rel.relationship_type === 'spouse') {
        flowEdges.push({
          id: rel.id,
          source: rel.person_a_id,
          target: rel.person_b_id,
          type: 'straight',
          label: '♥',
          labelStyle: { fill: '#B88B32', fontSize: 13 },
          style: {
            stroke: '#B88B32',
            strokeWidth: 2,
            strokeDasharray: '4 3',
          },
        });
      }
    }

    return { nodes: flowNodes, edges: flowEdges };
  }, [
    snapshot,
    layout,
    lineage,
    selectedPersonId,
    searchText,
    collapsedIds,
    toggleCollapse,
    handleNodeClick,
  ]);

  const generationsAvailable = useMemo(() => {
    if (!snapshot) return [];
    const gens = new Set(snapshot.persons.map((p) => p.generation));
    return Array.from(gens).sort((a, b) => a - b);
  }, [snapshot]);

  const jumpToGeneration = (gen: number) => {
    const targetNode = nodes.find((n) => n.data.person.generation === gen);
    if (targetNode) {
      setCenter(targetNode.position.x + 120, targetNode.position.y + 60, {
        zoom: 0.9,
        duration: 500,
      });
    }
  };

  useEffect(() => {
    const genParam = searchParams.get('generation');
    if (genParam && nodes.length > 0) {
      jumpToGeneration(Number(genParam));
    }
  }, [nodes.length]);

  const handleResetView = () => {
    setSelectedPersonId(null);
    setLineage(null);
    setBranchFilter('');
    setSearchText('');
    setCollapsedIds(new Set());
    setSearchParams({});
    setTimeout(() => fitView({ duration: 400, padding: 0.2 }), 50);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">
      {/* Top Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-serif-heritage text-3xl sm:text-4xl font-bold flex items-center gap-2.5">
            <Trees className="w-8 h-8 text-[var(--accent-forest)]" />
            Interactive Family Tree
          </h1>
          <p className="text-sm sm:text-base text-[var(--text-secondary)]">
            Click any family member to read their story, trace their lineage, or add a parent, child, spouse, or sibling.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'canvas' ? 'list' : 'canvas')}
            className="px-4 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-surface)] hover:bg-[var(--bg-muted)] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            {viewMode === 'canvas' ? (
              <>
                <List className="w-4 h-4" />
                Simple List View
              </>
            ) : (
              <>
                <Trees className="w-4 h-4" />
                Visual Tree View
              </>
            )}
          </button>

          {user ? (
            user.role !== 'viewer' && (
              <Link
                to="/add-details"
                className="btn-primary px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2"
              >
                <UserPlus className="w-4 h-4" />
                Add a Relative
              </Link>
            )
          ) : (
            <Link
              to={`/signin?redirect=${encodeURIComponent('/add-details')}`}
              className="btn-primary px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2"
            >
              <Lock className="w-4 h-4" />
              Sign In to Add Relative
            </Link>
          )}
        </div>
      </div>

      {/* Filter & Navigation Bar */}
      <div className="surface-card rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Highlight person by name..."
            aria-label="Highlight person by name"
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm"
          />
        </div>

        <select
          value={branchFilter}
          onChange={(e) => setBranchFilter(e.target.value)}
          aria-label="Filter by family branch"
          className="px-3 py-2 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm"
        >
          <option value="">All Family Branches</option>
          {snapshot?.branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.memberCount})
            </option>
          ))}
        </select>

        <select
          defaultValue=""
          onChange={(e) => {
            if (e.target.value) jumpToGeneration(Number(e.target.value));
          }}
          aria-label={`Jump to ${t('generation')}`}
          className="px-3 py-2 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm"
        >
          <option value="">Jump to {t('generation')}...</option>
          {generationsAvailable.map((g) => (
            <option key={g} value={g}>
              {t('generation')} {g}
            </option>
          ))}
        </select>

        {viewMode === 'canvas' && (
          <button
            type="button"
            onClick={() => fitView({ duration: 400, padding: 0.2 })}
            className="px-3.5 py-2 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-muted)] text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
            Fit Tree
          </button>
        )}

        <button
          type="button"
          onClick={handleResetView}
          className="px-3.5 py-2 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-muted)] text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          Full Tree
        </button>
      </div>

      {/* Lineage Breadcrumb Bar when a person is focused */}
      {lineage && selectedPersonId && (
        <div className="rounded-2xl border border-[#C59B43]/50 bg-[#C59B43]/12 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <GitBranch className="w-4 h-4 text-[#9E751E] dark:text-[#E5BE67]" />
            <span className="font-semibold">Lineage Highlight Active:</span>
            {lineage.breadcrumbPaths[0]?.map((step, i) => (
              <span key={step.id} className="inline-flex items-center gap-1.5">
                {i > 0 && <span>→</span>}
                <button
                  type="button"
                  onClick={() => handleNodeClick(step.id)}
                  className="underline font-medium hover:text-[var(--accent-forest)] cursor-pointer"
                >
                  {step.fullName}
                </button>
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedPersonId(null);
              setLineage(null);
            }}
            className="text-xs font-semibold px-3 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-warm)] cursor-pointer"
          >
            Clear Highlight
          </button>
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--text-secondary)] px-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-3 rounded border-2 border-solid border-emerald-700 inline-block" />
          Solid outline: Documented / Verified record
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-3 rounded border-2 border-dashed border-amber-600 inline-block" />
          Dashed outline: Oral history / Family accounts
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-3 rounded border-2 border-dotted border-stone-500 inline-block" />
          Dotted outline: Incomplete / Unverified
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-green-600 inline-block" />
          Green dot: Living family member
        </span>
      </div>

      {/* Main Content: Empty / Error / Tree Canvas / List View */}
      {loading ? (
        <div className="surface-card rounded-3xl h-[540px] flex items-center justify-center">
          <p className="text-[var(--text-secondary)] font-medium">Loading family tree...</p>
        </div>
      ) : error ? (
        <div className="surface-card rounded-3xl p-8 text-center space-y-3">
          <p className="text-red-700 dark:text-red-300 font-medium">{error}</p>
          <button
            type="button"
            onClick={() => void loadTree()}
            className="btn-primary px-5 py-2.5 rounded-xl font-semibold"
          >
            Try Again
          </button>
        </div>
      ) : !snapshot || snapshot.persons.length === 0 ? (
        <div className="surface-card rounded-3xl p-10 text-center space-y-4">
          <Sparkles className="w-10 h-10 text-[var(--accent-gold)] mx-auto" />
          <h2 className="font-serif-heritage text-2xl font-bold">
            Your Family Tree Is Ready to Begin
          </h2>
          <p className="text-[var(--text-secondary)] max-w-lg mx-auto">
            Add yourself first, and then add your parents above you, your brothers and sisters beside you, or your children below you.
          </p>
          <Link
            to="/add-details"
            className="btn-primary inline-flex items-center gap-2 px-6 py-3 rounded-xl font-semibold"
          >
            <UserPlus className="w-5 h-5" />
            Add First Person
          </Link>
        </div>
      ) : viewMode === 'list' ? (
        <div className="space-y-6">
          {generationsAvailable.map((gen) => {
            const members = (layout?.visiblePersons || []).filter((p) => p.generation === gen);
            if (members.length === 0) return null;
            return (
              <div key={gen} className="surface-card rounded-2xl p-5 space-y-3">
                <h2 className="font-serif-heritage text-2xl font-bold">
                  {t('generation')} {gen}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {members.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleNodeClick(p.id)}
                      className="flex items-center gap-3 p-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-muted)] text-left cursor-pointer"
                    >
                      <ProfilePortrait
                        fullName={p.fullName}
                        photoUrl={p.photoUrl}
                        thumbUrl={p.thumbUrl}
                        avatarConfig={p.avatarConfig}
                        size={50}
                      />
                      <div className="min-w-0">
                        <p className="font-semibold truncate">{p.fullName}</p>
                        <p className="text-xs text-[var(--text-secondary)] truncate">
                          {p.birthYear ? `Born ${p.birthYear}` : 'Birth year unknown'}
                          {p.occupation ? ` • ${p.occupation}` : ''}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="surface-card rounded-3xl overflow-hidden h-[620px] sm:h-[680px]">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            minZoom={0.25}
            maxZoom={1.75}
            nodesDraggable={false}
            nodesConnectable={false}
          >
            <Background gap={22} size={1} color="var(--border-warm)" />
            <Controls showInteractive={false} />
            {nodes.length > 4 && (
              <MiniMap
                pannable
                zoomable
                bgColor={theme === 'dark' ? '#101A14' : '#FAF6EE'}
                maskColor={theme === 'dark' ? 'rgba(16, 26, 20, 0.65)' : 'rgba(250, 246, 238, 0.65)'}
                style={{
                  border: '1px solid var(--border-warm)',
                  borderRadius: '12px',
                  overflow: 'hidden',
                }}
                nodeColor={(n) => {
                  const d = n.data as PersonNodeData;
                  if (d?.isSelected) return '#C59B43';
                  if (d?.isAncestor) return '#B88B32';
                  return theme === 'dark' ? '#4F775A' : '#1B3B2B';
                }}
              />
            )}
          </ReactFlow>
        </div>
      )}

      <PersonDetailModal
        personId={modalPersonId}
        allPersons={snapshot?.persons || []}
        relationships={snapshot?.relationships || []}
        onClose={() => setModalPersonId(null)}
        onSelectPerson={(id) => {
          setModalPersonId(id);
          void handleTraceLineage(id);
        }}
        onTraceLineage={(id) => {
          void handleTraceLineage(id);
        }}
      />
    </div>
  );
}

export function FamilyTreePage() {
  return (
    <ReactFlowProvider>
      <FamilyTreeInner />
    </ReactFlowProvider>
  );
}
