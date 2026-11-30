import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { LABELS, type Check, type Report, type Status } from '../domain/types';
import { prettyItemPosition } from '../utils';
import { RuleSource } from './RuleSource';

interface Props {
  report: Report;
  disabledRules: string[];
  onSelect: (id: string, item: number) => void;
}

type DimensionId = 'all' | 'layout' | 'structure' | 'visual' | 'manual_only';

function dimensionOf(check: Check): Exclude<DimensionId, 'all'> {
  const { mode } = check.rule;
  if (['title_length', 'body_count', 'review_ratio'].includes(mode)) return 'structure';
  if (mode === 'page_size' || mode.startsWith('body_')) return 'layout';
  if (['heading', 'presence', 'keywords', 'abstract_length', 'classification', 'toc', 'ai_declaration'].includes(mode)) return 'structure';
  if (mode.startsWith('caption_') || mode === 'footnote_brackets') return 'visual';
  return 'manual_only';
}

const DIMENSIONS: { id: Exclude<DimensionId, 'all'>; label: string }[] = [
  { id: 'layout', label: '版式与字体' },
  { id: 'structure', label: '栏目与篇幅' },
  { id: 'visual', label: '图表与脚注' },
  { id: 'manual_only', label: '人工复核项' },
];

export function FullReport({ report, disabledRules, onSelect }: Props) {
  const [filter, setFilter] = useState<Status | 'all'>('all');
  const [dimension, setDimension] = useState<DimensionId>('all');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  const enabled = useMemo(() => {
    const disabled = new Set(disabledRules);
    return report.checks.filter(check => !disabled.has(check.rule.id));
  }, [report.checks, disabledRules]);
  const applicable = useMemo(() => enabled.filter(c => c.status !== 'not_applicable'), [enabled]);

  const summaries = useMemo(() => DIMENSIONS.map(dim => {
    const group = applicable.filter(c => dimensionOf(c) === dim.id);
    const fail = group.filter(c => c.status === 'fail').length;
    const warning = group.filter(c => c.status === 'warning').length;
    const pass = group.filter(c => c.status === 'pass').length;
    const manual = group.filter(c => c.status === 'manual').length;
    const total = group.length;
    const tone = fail ? 'fail' : warning ? 'warning' : manual ? 'manual' : 'pass';
    const hint = fail ? `${fail} 项不符` : warning ? `${warning} 项建议` : manual ? `${manual} 项待核对` : `${pass} 项有线索`;
    const breakdown = `${fail} 项明确不符，${warning} 项建议调整，${manual} 项需人工确认，${pass} 项已发现线索`;
    const share = (count: number) => total ? (count / total) * 100 : 0;
    return { ...dim, total, hint, tone, breakdown, failPct: share(fail), warnPct: share(warning), passPct: share(pass) };
  }).filter(d => d.total > 0), [applicable]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enabled.filter(c => {
      if (filter === 'all' ? c.status === 'not_applicable' : c.status !== filter) return false;
      if (dimension !== 'all' && dimensionOf(c) !== dimension) return false;
      if (q && !c.rule.title.toLowerCase().includes(q) && !c.summary.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [enabled, filter, dimension, query]);

  return <div className="full-report">
    <section className="compliance-overview" aria-label="维度合规总览">
      {summaries.map(dim => (
        <button
          key={dim.id}
          type="button"
          className={`dim-row${dimension === dim.id ? ' active' : ''}`}
          aria-pressed={dimension === dim.id}
          title={dim.breakdown}
          onClick={() => setDimension(d => d === dim.id ? 'all' : dim.id)}
        >
          <div className="dim-head">
            <strong>{dim.label}</strong>
            <span className={`dim-hint ${dim.tone}`}>{dim.hint}</span>
          </div>
          <div className="dim-bar" aria-hidden="true">
            {dim.passPct > 0 && <i className="seg pass" style={{ width: `${dim.passPct}%` }}/>}
            {dim.warnPct > 0 && <i className="seg warning" style={{ width: `${dim.warnPct}%` }}/>}
            {dim.failPct > 0 && <i className="seg fail" style={{ width: `${dim.failPct}%` }}/>}
          </div>
        </button>
      ))}
    </section>

    <div className="report-search-bar">
      <label className="search-input-wrap">
        <Search size={13} aria-hidden="true"/>
        <input
          type="search"
          aria-label="搜索规则或说明"
          placeholder="搜索规则名称或说明…"
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
      </label>
      <select aria-label="按检查结果筛选" value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>
        <option value="all">全部适用 ({applicable.length})</option>
        {Object.entries(LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    </div>

    <div className="record-list">
      {rows.map(check => {
        const id = check.rule.id;
        return <article className="record-row" key={id}>
          <button type="button" className="record-title" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}>
            <span className={`record-dot ${check.status}`} aria-hidden="true"/>
            <span className="record-name">{check.rule.title}</span>
            <small>{check.executed ? LABELS[check.status] : check.status === 'not_applicable' ? '不适用' : '未执行'}</small>
          </button>
          {open === id && <div className="record-detail">
            <p>{check.summary}</p>
            {check.items.map((item, i) => <button type="button" className="record-location" key={i} onClick={() => onSelect(id, i)}>
              {prettyItemPosition(check.rule, item)} · {LABELS[item.status]}{item.formatSpan && <q>{item.formatSpan.text}{item.formatSpan.truncated && '…'}</q>}<br/>{item.observed}{item.expected && ' → ' + item.expected}
            </button>)}
            <blockquote>{check.rule.source.quote}</blockquote>
            <RuleSource source={check.rule.source}/>
            {check.executed && check.status !== 'not_applicable' && <button type="button" className="text-button" onClick={() => onSelect(id, -1)}>在页边查看整项记录</button>}
          </div>}
        </article>;
      })}
      {!rows.length && <p className="empty-records-hint">当前筛选条件下暂无记录。</p>}
    </div>
  </div>;
}
