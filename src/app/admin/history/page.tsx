'use client';

import { useState, useEffect, useMemo } from 'react';
import type { UserProfile } from '@/lib/types';
import type { AuditEventRecord } from '@/lib/audit-trail';
import { getGlobalAuditHistoryAction, getUsers } from '@/app/admin/actions';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  SlidersHorizontal,
  Calendar as CalendarIcon,
  User,
  FileText,
  Settings,
  Shield,
  History,
  ArrowRight,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { Pagination } from '@/components/ui/Pagination';
import { format, formatDistanceToNow, isWithinInterval, startOfDay, endOfDay } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import { Combobox } from '@/components/ui/combobox';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { DateRange } from 'react-day-picker';
import { Badge } from '@/components/ui/badge';
import { normalizeSearchText, translateStatus } from '@/lib/utils';
import LiquidLoader from '@/components/LiquidLoader';
import { HistoryDrawer } from '@/components/admin/HistoryDrawer';

const ITEMS_PER_PAGE = 12;

const MODULE_OPTIONS = [
  { value: '', label: 'Tous les modules' },
  { value: 'estimations', label: 'Estimations / Devis' },
  { value: 'boutique', label: 'Boutique / Commandes' },
  { value: 'produits', label: 'Produits' },
  { value: 'users', label: 'Utilisateurs' },
  { value: 'settings', label: 'Paramètres' },
  { value: 'system', label: 'Système' },
];

const ACTION_OPTIONS = [
  { value: '', label: 'Tous les types d’opération' },
  { value: 'create', label: 'Création' },
  { value: 'validate', label: 'Validation' },
  { value: 'transmit_supplier', label: 'Transmission fournisseur' },
  { value: 'status_change', label: 'Changement de statut' },
  { value: 'price_change', label: 'Modification de prix' },
  { value: 'archive', label: 'Archivage' },
  { value: 'cancel', label: 'Annulation / Corbeille' },
  { value: 'reactivate', label: 'Réactivation' },
  { value: 'update', label: 'Modification' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'Tous les statuts' },
  { value: 'pending', label: 'En attente' },
  { value: 'in_progress', label: 'En cours / Fournisseur' },
  { value: 'returned', label: 'Retournée' },
  { value: 'processed', label: 'Traitée / Validée' },
  { value: 'delivered', label: 'Livrée' },
  { value: 'archived', label: 'Archivée' },
  { value: 'trashed', label: 'Corbeille / Annulée' },
];

const moduleIcons: Record<string, React.ReactNode> = {
  estimations: <FileText className="h-4 w-4" />,
  quotes: <FileText className="h-4 w-4" />,
  boutique: <FileText className="h-4 w-4" />,
  produits: <Settings className="h-4 w-4" />,
  users: <User className="h-4 w-4" />,
  settings: <Settings className="h-4 w-4" />,
  system: <Shield className="h-4 w-4" />,
};

export default function HistoryPage() {
  const [events, setEvents] = useState<AuditEventRecord[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [selectedAction, setSelectedAction] = useState<string>('');
  const [selectedModule, setSelectedModule] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<string>('');
  const [documentQuery, setDocumentQuery] = useState<string>('');
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [currentPage, setCurrentPage] = useState(1);

  const [drawerDoc, setDrawerDoc] = useState<{
    id: string;
    type: AuditEventRecord['documentType'];
    label: string;
  } | null>(null);

  const { toast } = useToast();

  useEffect(() => {
    setIsLoading(true);
    Promise.all([
      getGlobalAuditHistoryAction(),
      getUsers({ limit: 1000 }).catch(() => ({ users: [] })),
    ])
      .then(([{ events: evs }, { users }]) => {
        setEvents(evs);
        setAllUsers(users);
        setIsLoading(false);
      })
      .catch((err) => {
        console.error('Failed to load global audit history:', err);
        toast({
          variant: 'destructive',
          title: 'Erreur',
          description: 'Impossible de charger l’historique complet.',
        });
        setIsLoading(false);
      });
  }, [toast]);

  const filteredEvents = useMemo(() => {
    const q = normalizeSearchText(documentQuery);
    return events.filter((ev) => {
      if (selectedUserId && ev.userId !== selectedUserId) return false;
      if (selectedAction && ev.actionType !== selectedAction) return false;
      if (selectedModule && ev.module !== selectedModule) return false;
      if (selectedStatus && ev.newStatus !== selectedStatus && ev.previousStatus !== selectedStatus) {
        return false;
      }
      if (q) {
        const hay = [
          ev.documentId,
          ev.documentLabel,
          ev.userName,
          ev.actionLabel,
          ev.details,
        ]
          .map((s) => normalizeSearchText(s || ''))
          .join(' ');
        if (!hay.includes(q)) return false;
      }
      if (dateRange?.from) {
        const end = dateRange.to ?? dateRange.from;
        const evDate = new Date(ev.timestamp);
        if (
          Number.isNaN(evDate.getTime()) ||
          !isWithinInterval(evDate, {
            start: startOfDay(dateRange.from),
            end: endOfDay(end),
          })
        ) {
          return false;
        }
      }
      return true;
    });
  }, [events, selectedUserId, selectedAction, selectedModule, selectedStatus, documentQuery, dateRange]);

  const totalPages = Math.max(1, Math.ceil(filteredEvents.length / ITEMS_PER_PAGE));
  const paginatedEvents = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredEvents.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredEvents, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedUserId, selectedAction, selectedModule, selectedStatus, documentQuery, dateRange]);

  const userOptions = useMemo(
    () => [
      { label: 'Tous les utilisateurs', value: '' },
      ...allUsers.map((u) => ({ label: u.displayName || u.email || u.uid, value: u.uid })),
    ],
    [allUsers]
  );

  const resetFilters = () => {
    setSelectedUserId('');
    setSelectedAction('');
    setSelectedModule('');
    setSelectedStatus('');
    setDocumentQuery('');
    setDateRange(undefined);
  };

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Historique &amp; Traçabilité</CardTitle>
          <CardDescription>Chargement de la piste d’audit...</CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center items-center py-20">
          <LiquidLoader size={48} />
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <History className="w-5 h-5 text-blue-600" />
              Historique global &amp; Traçabilité
            </CardTitle>
            <CardDescription>
              Journal centralisé et infalsifiable de toutes les opérations enregistrées ({filteredEvents.length} événement{filteredEvents.length > 1 ? 's' : ''}).
            </CardDescription>
          </div>
          <Badge variant="outline" className="w-fit gap-1.5 px-3 py-1 text-xs">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            Journal protégé en lecture seule
          </Badge>
        </CardHeader>

        <CardContent className="space-y-6">
          {/* Multi-criteria Filters */}
          <div className="p-4 border rounded-2xl bg-slate-50/70 dark:bg-white/5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* Document / Search */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={documentQuery}
                  onChange={(e) => setDocumentQuery(e.target.value)}
                  placeholder="Document, ID, client ou détail..."
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-black/20 text-sm outline-none focus:border-blue-500"
                />
              </div>

              {/* User */}
              <Combobox
                items={userOptions}
                value={selectedUserId}
                onValueChange={(v) => setSelectedUserId(v || '')}
                placeholder="Filtrer par utilisateur"
                searchPlaceholder="Rechercher un utilisateur..."
              />

              {/* Period */}
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="w-full justify-start text-left font-normal h-10 rounded-xl bg-white dark:bg-black/20">
                    <CalendarIcon className="mr-2 h-4 w-4 text-slate-400" />
                    {dateRange?.from ? (
                      dateRange.to ? (
                        <>
                          {format(dateRange.from, 'dd MMM yyyy', { locale: fr })} –{' '}
                          {format(dateRange.to, 'dd MMM yyyy', { locale: fr })}
                        </>
                      ) : (
                        format(dateRange.from, 'dd MMM yyyy', { locale: fr })
                      )
                    ) : (
                      <span>Filtrer par période</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    initialFocus
                    mode="range"
                    defaultMonth={dateRange?.from}
                    selected={dateRange}
                    onSelect={setDateRange}
                    numberOfMonths={2}
                    locale={fr}
                  />
                </PopoverContent>
              </Popover>

              {/* Action type */}
              <select
                value={selectedAction}
                onChange={(e) => setSelectedAction(e.target.value)}
                className="h-10 px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-black/20 text-sm outline-none"
              >
                {ACTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>

              {/* Status */}
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="h-10 px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-black/20 text-sm outline-none"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>

              {/* Module */}
              <div className="flex items-center gap-2">
                <select
                  value={selectedModule}
                  onChange={(e) => setSelectedModule(e.target.value)}
                  className="flex-1 h-10 px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-black/20 text-sm outline-none"
                >
                  {MODULE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                {(selectedUserId || selectedAction || selectedModule || selectedStatus || documentQuery || dateRange) && (
                  <Button variant="ghost" size="sm" onClick={resetFilters} className="shrink-0">
                    <SlidersHorizontal className="w-4 h-4 mr-1" />
                    Réinitialiser
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Events Timeline */}
          <div className="space-y-3">
            {paginatedEvents.length > 0 ? (
              paginatedEvents.map((ev) => {
                const dt = new Date(ev.timestamp);
                const validDate = !Number.isNaN(dt.getTime()) && dt.getFullYear() > 1970;
                return (
                  <div
                    key={ev.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border rounded-2xl hover:bg-slate-50/80 dark:hover:bg-white/5 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0 mt-0.5">
                        {moduleIcons[ev.module] || <History className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm">{ev.actionLabel}</span>
                          <Badge variant="outline" className="text-[10px] uppercase">{ev.module}</Badge>
                          {ev.source === 'legacy' && (
                            <Badge variant="secondary" className="text-[10px]">Antérieur</Badge>
                          )}
                          {(ev.previousStatus || ev.newStatus) && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600">
                              {ev.previousStatus ? translateStatus(ev.previousStatus, 'fr') : '—'}
                              <ArrowRight className="w-3 h-3" />
                              {ev.newStatus ? translateStatus(ev.newStatus, 'fr') : '—'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          <span className="font-semibold">{ev.documentLabel || ev.documentId}</span>
                          {ev.details ? ` — ${ev.details}` : ''}
                        </p>
                        <div className="flex items-center gap-3 text-[11px] text-slate-500">
                          <span>Par <strong className="text-slate-700 dark:text-slate-200">{ev.userName}</strong> ({ev.userRole})</span>
                          <span>•</span>
                          <span>
                            {validDate ? format(dt, 'dd MMM yyyy à HH:mm:ss', { locale: fr }) : 'Date inconnue'}
                            {validDate && ` (${formatDistanceToNow(dt, { addSuffix: true, locale: fr })})`}
                          </span>
                        </div>
                      </div>
                    </div>

                    {ev.documentId && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="shrink-0 rounded-xl gap-1.5"
                        onClick={() =>
                          setDrawerDoc({
                            id: ev.documentId,
                            type: ev.documentType,
                            label: ev.documentLabel || ev.documentId,
                          })
                        }
                      >
                        <History className="w-3.5 h-3.5" />
                        Chronologie
                      </Button>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="text-center py-12 text-slate-500">
                <p className="font-semibold">Aucune activité trouvée</p>
                <p className="text-xs mt-1">Essayez d’ajuster vos filtres.</p>
              </div>
            )}
          </div>

          {totalPages > 1 && (
            <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} />
          )}
        </CardContent>
      </Card>

      <HistoryDrawer
        open={Boolean(drawerDoc)}
        onClose={() => setDrawerDoc(null)}
        documentId={drawerDoc?.id || null}
        documentType={drawerDoc?.type}
        documentTitle={drawerDoc?.label}
      />
    </>
  );
}
