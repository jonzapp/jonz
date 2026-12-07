import { useState } from 'react';

import { claimJohn, claimNextTurn, coverJohn, markDone, rollCall } from '@/api/johns';
import { pickPhoto, uploadProof } from '@/api/photos';
import { useMove } from '@/hooks/use-move';
import { useUndoOffer } from '@/hooks/use-undo-offer';
import { useWords } from '@/hooks/use-words';

/**
 * Saying you did a John nobody was dealt in a week (claims.md, part 4): the
 * John and the week, whether that claims a housemate's turn (else it's done
 * early), and what to do with the turn once it's done (open its sheet).
 */
export interface NextTurnTarget {
  johnId: string;
  weekId: string;
  claims: boolean;
  then?: (turnId: string) => void;
}

/** How a tick goes: covering, claiming, with who did it, or as a John nobody was dealt. */
interface TickHow {
  cover?: boolean;
  claimFor?: string;
  crew?: readonly string[];
  nextTurn?: NextTurnTarget;
}

/** Send a tick, with a photo's path only when there is one. It answers with the John done: this one, or the turn a John nobody was dealt counted as. */
async function sendTick(assignmentId: string, { cover, claimFor, crew, nextTurn }: TickHow, ...photo: [] | [string]): Promise<string> {
  const [photoPath] = photo;
  if (nextTurn) return claimNextTurn(nextTurn.johnId, nextTurn.weekId, { crew, photoPath });
  if (claimFor) await claimJohn(assignmentId, crew, photoPath);
  else if (crew) await rollCall(assignmentId, crew, photoPath);
  else if (cover) await coverJohn(assignmentId, ...photo);
  else await markDone(assignmentId, ...photo);
  return assignmentId;
}

/**
 * Ticking one John: as it is, or with a photo receipt from the camera or the
 * library, uploaded first. `problem` is the sentence to show when the photo
 * or the database said no. With `cover`, the John is a housemate's and the
 * tick covers it (cover_john) rather than marking your own done. With
 * `claimFor` (its holder), it's a housemate's John you did before it could
 * be covered (claim_john, claims.md). With `crew`, it's ticked with who
 * did it (the roll call, crew.ts), or claimed with them. With `nextTurn`,
 * it's a John nobody was dealt in a week, said done as its next turn
 * (claim_next_turn), its photo kept with the John. A tick that lands
 * offers Undo in a toast.
 */
export type TickVia = 'tick' | 'camera' | 'library';

export function useTick(houseId: string, assignmentId: string, how: TickHow = {}) {
  const { cover = false, claimFor, crew, nextTurn } = how;
  const words = useWords();
  const move = useMove(houseId);
  const offer = useUndoOffer(houseId);
  const photo = usePhotoProof(houseId, nextTurn?.johnId ?? assignmentId);
  const { uploading } = photo;
  // The way the latest tick went, so only the button tapped looks busy.
  const [via, setVia] = useState<TickVia>('tick');

  async function run(...photo: [] | [string]): Promise<boolean> {
    let turn = assignmentId;
    const ok = await move.run(async () => {
      turn = await sendTick(assignmentId, how, ...photo);
    });
    if (ok) {
      offered(turn);
      nextTurn?.then?.(turn);
    }
    return ok;
  }

  async function tickWithPhoto(source: 'camera' | 'library') {
    setVia(source);
    const path = await photo.take(source);
    if (path) await run(path);
  }

  function offered(turn: string) {
    if (cover) return offer(words('wall.history.covered'), 'cover', turn);
    // A claim is kept as a cover, unless its holder is among who did it: then it's their tick (claims.md).
    const asCover = nextTurn ? nextTurn.claims : claimFor !== undefined && !crew?.includes(claimFor);
    offer(words('wall.history.ticked'), asCover ? 'cover' : 'tick', turn);
  }

  async function tick() {
    photo.clear();
    setVia('tick');
    return run();
  }

  return {
    pending: move.pending,
    uploading,
    busy: move.pending || uploading,
    /** Which way is waiting on the server, if one is: the button to show busy. */
    waiting: move.pending || uploading ? via : null,
    /** Whether another way is waiting, so this way's button holds still (the sheet's buttons aren't one row). */
    held: (way: TickVia) => (move.pending || uploading) && via !== way,
    /** What a busy button says: ticking, or sending the photo first. */
    busyLabel: uploading ? words('john.row.uploading') : words('john.row.ticking'),
    problem: photo.problem ?? move.problem,
    tick,
    tickWithPhoto,
  };
}

/**
 * The photo receipt for a tick: picked from the camera or the library, then
 * uploaded. `take` gives the uploaded photo's path, or null when none was
 * picked or it failed (`problem` then says why).
 */
function usePhotoProof(houseId: string, assignmentId: string) {
  const words = useWords();
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function take(source: 'camera' | 'library'): Promise<string | null> {
    setProblem(null);
    let uri: string | null;
    try {
      uri = await pickPhoto(source);
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : words('john.row.photoFailed'));
      return null;
    }
    if (!uri) return null;
    setUploading(true);
    try {
      return await uploadProof(houseId, assignmentId, uri);
    } catch {
      setProblem(words('john.row.photoFailed'));
      return null;
    } finally {
      setUploading(false);
    }
  }

  return { uploading, problem, clear: () => setProblem(null), take };
}
