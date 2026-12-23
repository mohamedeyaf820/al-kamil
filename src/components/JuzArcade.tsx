import { Check } from 'lucide-react';
import type { JuzAssignment } from '../types/kamil';

interface JuzArcadeProps {
  assignments: JuzAssignment[];
  currentUserId: string;
  /** Sans cette fonction, l'arcade est une simple image (cartes de l'accueil). */
  onSelectJuz?: (juzNumber: number) => void;
}

function describe(a: JuzAssignment): { state: string; label: string } {
  if (a.completed) return { state: 'is-read', label: 'validé' };
  if (a.userId && a.halfDone) return { state: 'is-half', label: 'à moitié lu' };
  if (a.userId) return { state: 'is-taken', label: 'en cours' };
  if (a.releasedForHelp) return { state: 'is-help', label: 'libéré, à reprendre' };
  return { state: 'is-free', label: 'libre' };
}

/** Les 30 juz en 30 arches : une arche s'illumine quand son juz est lu. */
export function JuzArcade({ assignments, currentUserId, onSelectJuz }: JuzArcadeProps) {
  if (!onSelectJuz) {
    const read = assignments.filter((a) => a.completed).length;
    return (
      <div className="arcade is-mini" role="img" aria-label={`${read} juz validés sur 30`}>
        {assignments.map((a) => (
          <span
            key={a.juzNumber}
            className={`arch ${describe(a).state} ${a.userId === currentUserId ? 'is-mine' : ''}`}
          />
        ))}
      </div>
    );
  }

  return (
    <ul className="arcade" aria-label="Avancement des 30 juz">
      {assignments.map((a) => {
        const { state, label } = describe(a);
        const mine = a.userId === currentUserId;
        return (
          <li key={a.juzNumber}>
            <button
              type="button"
              className={`arch tabular ${state} ${mine ? 'is-mine' : ''}`}
              onClick={() => onSelectJuz(a.juzNumber)}
              aria-label={`Juz ${a.juzNumber}, ${label}${mine ? ', à moi' : ''}`}
            >
              {a.completed && <Check size={11} strokeWidth={3.5} aria-hidden="true" />}
              <span>{a.juzNumber}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
