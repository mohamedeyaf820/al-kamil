import { useState } from 'react';
import { Award, ChevronDown, ChevronUp } from 'lucide-react';
import type { ArchivedRound } from '../types/kamil';
import { formatArchivedRange } from '../utils/cycle';

interface HistoryViewProps {
  history: ArchivedRound[];
}

export function HistoryView({ history }: HistoryViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(history[0]?.id ?? null);

  const totalCompletedRounds = history.filter((h) => h.completedCount === 30).length;

  return (
    <section aria-label="Historique des cycles clôturés">
      <div className="section-header">
        <div>
          <h2 className="section-title">Historique des clôtures</h2>
          <p className="section-desc">
            {history.length === 0
              ? 'Les bilans des clôtures de ce Khatm apparaîtront ici.'
              : `${history.length} tour${history.length > 1 ? 's' : ''} archivé${history.length > 1 ? 's' : ''} · ${totalCompletedRounds} Khatm complet${totalCompletedRounds > 1 ? 's' : ''} (30/30 juz).`}
          </p>
        </div>
      </div>

      {history.length === 0 ? (
        <div className="panel empty-state">
          <strong>Aucun tour archivé pour le moment</strong>
          <span>Dès que ce cycle sera clôturé, son bilan complet sera sauvegardé ici.</span>
        </div>
      ) : (
        <div className="history-list">
          {history.map((round) => {
            const pct = Math.round((round.completedCount / 30) * 100);
            const isFull = round.completedCount === 30;
            const isExpanded = expandedId === round.id;

            return (
              <article key={round.id} className="history-card">
                <button
                  type="button"
                  className="history-head"
                  onClick={() => setExpandedId(isExpanded ? null : round.id)}
                  aria-expanded={isExpanded}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <span
                      style={{
                        width: 42,
                        height: 42,
                        borderRadius: 12,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: isFull ? 'var(--gold-soft)' : 'var(--emerald-soft)',
                        color: isFull ? 'var(--gold-text)' : 'var(--emerald)',
                        flexShrink: 0,
                      }}
                    >
                      <Award size={20} />
                    </span>
                    <div>
                      <strong style={{ fontSize: 'var(--text-heading)', display: 'block' }}>
                        Tour {round.roundNumber}{isFull ? ' : Khatm complet' : ''}
                      </strong>
                      <span style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                        {formatArchivedRange(round.startDate, round.endDate)} · {round.participantsCount} participant{round.participantsCount > 1 ? 's' : ''}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                    <div style={{ textAlign: 'right', minWidth: 110 }}>
                      <div className="tabular" style={{ fontWeight: 700, color: isFull ? 'var(--gold-text)' : 'var(--emerald)' }}>
                        {round.completedCount} / 30 juz ({pct} %)
                      </div>
                      <div className="progress-bar-track" style={{ marginTop: 5 }}>
                        <div
                          className={`progress-bar-fill ${isFull ? 'is-gold' : ''}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                    {isExpanded ? <ChevronUp size={18} color="var(--text-muted)" /> : <ChevronDown size={18} color="var(--text-muted)" />}
                  </div>
                </button>

                {isExpanded && (
                  <div className="history-detail">
                    <div className="history-readers-grid">
                      {round.readersSummary.map((rs, i) => (
                        <div key={`${rs.name}-${i}`} className="history-reader-item">
                          <div style={{ fontWeight: 700 }}>{rs.name}</div>
                          <div className="tabular" style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                            Juz {rs.juzNumbers.join(', ')} · {rs.completedCount}/{rs.juzNumbers.length} validé{rs.completedCount > 1 ? 's' : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
