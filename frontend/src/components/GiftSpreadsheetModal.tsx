import React, { useEffect, useId, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  Download,
  RotateCw,
  X,
  AlertCircle,
  Gift,
  Layers,
  Building2,
  ArrowDownAZ,
  FileText,
} from 'lucide-react';
import { api } from '../lib/api';
import hospitalLogo from '../assets/logo-hrsj.jpg';

interface CurrentFilters {
  search: string;
  activeFilter: 'all' | 'active' | 'inactive';
  cardFilter: 'all' | 'retrieved' | 'pending';
  giftFilter: 'all' | 'received' | 'pending';
  leaveFilter: 'all' | 'maternity' | 'inss';
  departmentFilter: string;
  birthDateFilter: string;
  admissionDateFilter: string;
  letterFilter: string;
  activeFiltersCount: number;
}

interface GiftSpreadsheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  departmentsList: string[];
  currentFilters: CurrentFilters;
}

type GroupByOption = 'none' | 'department' | 'initial';

export const GiftSpreadsheetModal: React.FC<GiftSpreadsheetModalProps> = ({
  isOpen,
  onClose,
  departmentsList,
  currentFilters,
}) => {
  const currentYear = new Date().getFullYear();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [title, setTitle] = useState(`CONTROLE DE RETIRADA — BRINDE DE NATAL ${currentYear}`);
  const [subtitle, setSubtitle] = useState(
    'Associação dos Funcionários do Hospital Regional de São Jerônimo',
  );
  const [scope, setScope] = useState<'active' | 'all' | 'filtered'>('active');
  const [groupBy, setGroupBy] = useState<GroupByOption>('none');
  const [selectedDepartment, setSelectedDepartment] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'name' | 'department'>('name');
  const [includeDepartment, setIncludeDepartment] = useState<boolean>(false);
  const [extraBlankRows, setExtraBlankRows] = useState<number>(10);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Sync open state with native <dialog> showModal()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      setError(null);
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Fallback light-dismiss for browsers without native closedby="any" (e.g., Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    let pressedOutside = false;
    const handlePointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('pointerup', handlePointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = '';
    }
    onClose();
  };

  const handleGroupByChange = (next: GroupByOption) => {
    setGroupBy(next);
    if (next !== 'none' && extraBlankRows === 10) {
      setExtraBlankRows(3);
    } else if (next === 'none' && extraBlankRows === 3) {
      setExtraBlankRows(10);
    }
  };

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsExporting(true);
    setError(null);

    try {
      const activeParam =
        currentFilters.activeFilter === 'all'
          ? undefined
          : currentFilters.activeFilter === 'active';
      const cardParam =
        currentFilters.cardFilter === 'all'
          ? undefined
          : currentFilters.cardFilter === 'retrieved';
      const giftParam =
        currentFilters.giftFilter === 'all'
          ? undefined
          : currentFilters.giftFilter === 'received';
      const maternityLeaveParam = currentFilters.leaveFilter === 'maternity' ? true : undefined;
      const inssLeaveParam = currentFilters.leaveFilter === 'inss' ? true : undefined;

      const { blob, filename } = await api.downloadGiftSpreadsheet({
        scope,
        groupBy,
        title,
        subtitle,
        includeDepartment: groupBy === 'department' ? false : includeDepartment,
        sortBy: groupBy === 'none' ? sortBy : 'name',
        extraBlankRows,
        ...(scope === 'filtered'
          ? {
              search: currentFilters.search || undefined,
              active: activeParam,
              cardRetrieved: cardParam,
              giftReceived: giftParam,
              maternityLeave: maternityLeaveParam,
              inssLeave: inssLeaveParam,
              department:
                currentFilters.departmentFilter === 'all'
                  ? undefined
                  : currentFilters.departmentFilter,
              birthDate: currentFilters.birthDateFilter || undefined,
              admissionDate: currentFilters.admissionDateFilter || undefined,
              letter:
                currentFilters.letterFilter === 'all' ? undefined : currentFilters.letterFilter,
            }
          : {
              department: selectedDepartment === 'all' ? undefined : selectedDepartment,
            }),
      });

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);

      onClose();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Não foi possível gerar a planilha. Tente novamente.';
      setError(message);
    } finally {
      setIsExporting(false);
    }
  };

  const showDeptColInPreview = groupBy !== 'department' && includeDepartment;

  const previewTabs =
    groupBy === 'department'
      ? ['Resumo Geral', 'Administração', 'Enfermagem', 'Farmácia', 'Higienização', '...']
      : groupBy === 'initial'
      ? ['Resumo Geral', 'A', 'B', 'C', 'D', 'E', '...', 'Z']
      : [`Brinde de Natal ${currentYear}`];

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleClose}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto w-[min(94vw,660px)] max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 shadow-2xl p-0 backdrop:bg-slate-950/60 backdrop:backdrop-blur-xs"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-gradient-to-r from-sky-50/80 via-white to-emerald-50/60 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
            <Gift className="w-5 h-5" />
          </div>
          <div>
            <h1 id={titleId} className="text-base font-black tracking-tight text-slate-900 dark:text-white">
              Exportar Planilha — Brinde de Natal
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              Modelo timbrado em Excel (.xlsx) pronto para impressão em A4 e Google Planilhas.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar janela"
          className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleExport} className="p-6 space-y-5">
        {/* Live Header + Tabs Preview Card */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-white shadow-2xs">
          <div className="px-4 py-3 flex items-center justify-between gap-4 border-b-2 border-[#2B74B9]">
            <img
              src={hospitalLogo}
              alt="Hospital Regional de São Jerônimo"
              className="h-11 w-auto object-contain shrink-0"
            />
            <div className="text-right min-w-0">
              <div className="text-[9px] font-black tracking-wider text-[#2B74B9] uppercase">
                Associação dos Funcionários • HRSJ
              </div>
              <div className="text-xs font-black text-[#1B4978] uppercase leading-tight truncate">
                {title || `CONTROLE DE RETIRADA — BRINDE DE NATAL ${currentYear}`}
              </div>
              <div className="text-[9px] italic text-slate-500 truncate">
                {subtitle || 'Associação dos Funcionários do Hospital Regional de São Jerônimo'}
              </div>
            </div>
          </div>

          <div className="px-3 py-1.5 bg-[#EFF6FF] border-b border-[#BFDBFE] flex items-center justify-between text-[9px] font-bold text-[#1B4978]">
            <span>
              Emissão: {new Date().toLocaleDateString('pt-BR')}
              {groupBy === 'department' && '  •  Setor: Enfermagem'}
              {groupBy === 'initial' && '  •  Inicial: Letra A'}
            </span>
            <span>Responsável pela entrega: _________________</span>
          </div>

          <div
            className={`grid ${
              showDeptColInPreview
                ? 'grid-cols-[26px_1.3fr_0.9fr_0.8fr_1.2fr_1.1fr]'
                : 'grid-cols-[28px_1.5fr_0.85fr_1.35fr_1.2fr]'
            } bg-[#1B4978] text-white text-[8px] font-bold uppercase tracking-wide`}
          >
            <div className="px-1.5 py-1.5 text-center border-r border-[#2B74B9]">Nº</div>
            <div className="px-2 py-1.5 border-r border-[#2B74B9]">Nome do Funcionário</div>
            {showDeptColInPreview && (
              <div className="px-1.5 py-1.5 border-r border-[#2B74B9]">Setor</div>
            )}
            <div className="px-1.5 py-1.5 text-center border-r border-[#2B74B9]">Data Retirada</div>
            <div className="px-1.5 py-1.5 text-center border-r border-[#2B74B9]">Nome Completo (Quem Retirou)</div>
            <div className="px-1.5 py-1.5 text-center">Assinatura</div>
          </div>

          <div
            className={`grid ${
              showDeptColInPreview
                ? 'grid-cols-[26px_1.3fr_0.9fr_0.8fr_1.2fr_1.1fr]'
                : 'grid-cols-[28px_1.5fr_0.85fr_1.35fr_1.2fr]'
            } text-[9px] text-slate-700 bg-white border-b border-slate-200`}
          >
            <div className="px-1.5 py-2 text-center text-slate-400 border-r border-slate-200">1</div>
            <div className="px-2 py-2 font-bold text-slate-900 border-r border-slate-200 truncate">
              Adriana da Rosa
            </div>
            {showDeptColInPreview && (
              <div className="px-1.5 py-2 text-slate-500 border-r border-slate-200 truncate">
                Higienização
              </div>
            )}
            <div className="px-1.5 py-2 border-r border-slate-200" />
            <div className="px-1.5 py-2 border-r border-slate-200" />
            <div className="px-1.5 py-2" />
          </div>

          {/* Mini Spreadsheet Tabs Bar Preview */}
          <div className="px-2 pt-1.5 bg-slate-100 border-t border-slate-200 flex items-center gap-1 overflow-x-auto">
            {previewTabs.map((tab, idx) => (
              <span
                key={tab}
                className={`px-2.5 py-1 text-[9px] font-bold rounded-t-md border border-b-0 whitespace-nowrap ${
                  idx === (groupBy === 'none' ? 0 : 1)
                    ? 'bg-white text-[#1B4978] border-slate-300 shadow-2xs'
                    : 'bg-slate-200/70 text-slate-600 border-transparent'
                }`}
              >
                {tab}
              </span>
            ))}
          </div>
        </div>

        {/* Tab Division Mode Selector */}
        <div className="space-y-2">
          <div className="flex items-center space-x-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
            <Layers className="w-3.5 h-3.5 text-emerald-600" />
            <span>Organização em Abas</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => handleGroupByChange('none')}
              className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                groupBy === 'none'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 ring-1 ring-emerald-500'
                  : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center space-x-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                <FileText className={`w-3.5 h-3.5 ${groupBy === 'none' ? 'text-emerald-600' : 'text-slate-400'}`} />
                <span>Aba Única</span>
              </div>
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                Todos os funcionários juntos em uma lista contínua.
              </p>
            </button>

            <button
              type="button"
              onClick={() => handleGroupByChange('department')}
              className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                groupBy === 'department'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 ring-1 ring-emerald-500'
                  : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center space-x-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                <Building2 className={`w-3.5 h-3.5 ${groupBy === 'department' ? 'text-emerald-600' : 'text-slate-400'}`} />
                <span>Abas por Setor</span>
              </div>
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                Uma aba para cada setor + Resumo Geral no início.
              </p>
            </button>

            <button
              type="button"
              onClick={() => handleGroupByChange('initial')}
              className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                groupBy === 'initial'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 ring-1 ring-emerald-500'
                  : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center space-x-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                <ArrowDownAZ className={`w-3.5 h-3.5 ${groupBy === 'initial' ? 'text-emerald-600' : 'text-slate-400'}`} />
                <span>Abas por Inicial (A–Z)</span>
              </div>
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                Uma aba para cada letra inicial + Resumo Geral.
              </p>
            </button>
          </div>
        </div>

        {/* Customization Form */}
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Título no Cabeçalho da Planilha
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
                className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                placeholder={`CONTROLE DE RETIRADA — BRINDE DE NATAL ${currentYear}`}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Subtítulo
              </label>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Funcionários Incluídos
              </label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as 'active' | 'all' | 'filtered')}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 focus:outline-none cursor-pointer"
              >
                <option value="active">Todos os funcionários ativos (Recomendado)</option>
                <option value="all">Todos os cadastrados (ativos e inativos)</option>
                <option value="filtered">
                  Usar filtros atuais da tela
                  {currentFilters.activeFiltersCount > 0
                    ? ` (${currentFilters.activeFiltersCount} ativo${currentFilters.activeFiltersCount > 1 ? 's' : ''})`
                    : ''}
                </option>
              </select>
            </div>

            {groupBy === 'none' ? (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Ordenação da Lista
                </label>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'name' | 'department')}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 focus:outline-none cursor-pointer"
                >
                  <option value="name">Ordem alfabética (Nome A–Z)</option>
                  <option value="department">Agrupado por Setor (depois Nome)</option>
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Linhas Extras em Branco (por aba)
                </label>
                <select
                  value={extraBlankRows}
                  onChange={(e) => setExtraBlankRows(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 focus:outline-none cursor-pointer"
                >
                  <option value={0}>Nenhuma linha extra</option>
                  <option value={3}>3 linhas extras por aba (Recomendado)</option>
                  <option value={5}>5 linhas extras por aba</option>
                  <option value={10}>10 linhas extras por aba</option>
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {scope !== 'filtered' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Filtrar por Setor (Opcional)
                </label>
                <select
                  value={selectedDepartment}
                  onChange={(e) => setSelectedDepartment(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 focus:outline-none cursor-pointer"
                >
                  <option value="all">Todos os setores</option>
                  {departmentsList.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {groupBy === 'none' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Linhas Extras em Branco (Inclusões Manuais)
                </label>
                <select
                  value={extraBlankRows}
                  onChange={(e) => setExtraBlankRows(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 focus:outline-none cursor-pointer"
                >
                  <option value={0}>Nenhuma linha extra</option>
                  <option value={3}>3 linhas extras</option>
                  <option value={5}>5 linhas extras</option>
                  <option value={10}>10 linhas extras (Recomendado)</option>
                  <option value={20}>20 linhas extras</option>
                </select>
              </div>
            )}
          </div>

          {groupBy !== 'department' && (
            <label className="flex items-center space-x-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 cursor-pointer hover:bg-slate-100/80 dark:hover:bg-slate-800 transition">
              <input
                type="checkbox"
                checked={includeDepartment}
                onChange={(e) => setIncludeDepartment(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-600 border-slate-300 focus:ring-emerald-500 cursor-pointer accent-emerald-600"
              />
              <div>
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Incluir coluna "Setor / Departamento"
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Facilita a conferência de homônimos e a entrega por setor do hospital.
                </div>
              </div>
            </label>
          )}
        </div>

        {error && (
          <div className="flex items-center space-x-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            disabled={isExporting}
            className="px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>

          <button
            type="submit"
            disabled={isExporting}
            className="flex items-center space-x-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold rounded-xl shadow-md shadow-emerald-600/20 transition cursor-pointer disabled:opacity-60"
          >
            {isExporting ? (
              <>
                <RotateCw className="w-4 h-4 animate-spin" />
                <span>Gerando Planilha...</span>
              </>
            ) : (
              <>
                <FileSpreadsheet className="w-4 h-4" />
                <span>Baixar Planilha (.xlsx)</span>
                <Download className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </form>
    </dialog>
  );
};
