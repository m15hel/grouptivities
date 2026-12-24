// The lookahead scheduler: it hands out the notes that fall inside the next small window of time, in order, once each, and wraps at the end of the loop.
// It knows nothing about audio, only times, so it can be tested with a fake clock.

import type { MusicLoop, MusicNote } from "./kartMusicPatterns";

export interface ScheduledNote {
  note: MusicNote;
  /** When to play it, on the audio clock. */
  time: number;
  /** How long one sixteenth step lasts at the current tempo, to turn the note's length into seconds. */
  stepSeconds: number;
}

export class MusicScheduler {
  private readonly notesByStep: MusicNote[][];
  private nextStep = 0;
  private nextTime: number;
  private tempoScale = 1;
  private readonly loop: MusicLoop;

  constructor(loop: MusicLoop, startTime: number) {
    this.loop = loop;
    this.nextTime = startTime;
    this.notesByStep = Array.from({ length: loop.steps }, () => []);
    for (const note of loop.notes) this.notesByStep[note.step % loop.steps].push(note);
  }

  /** Plays faster (above 1) or slower from the next step on. */
  setTempoScale(scale: number): void {
    this.tempoScale = Math.max(0.25, scale);
  }

  get stepSeconds(): number {
    return 60 / (this.loop.bpm * this.tempoScale) / 4;
  }

  /** The step the scheduler will hand out next, counted from the start of the loop. */
  get position(): number {
    return this.nextStep % this.loop.steps;
  }

  /**
   * Every note that starts before `now + lookahead` and was not handed out before. If the clock jumped far ahead
   * (a hidden tab), the missed steps are skipped instead of played all at once.
   */
  collect(now: number, lookahead: number): ScheduledNote[] {
    const due: ScheduledNote[] = [];
    while (this.nextTime < now - this.stepSeconds * 2) this.advance();
    while (this.nextTime < now + lookahead) {
      const step = this.stepSeconds;
      for (const note of this.notesByStep[this.position]) due.push({ note, time: Math.max(this.nextTime, now), stepSeconds: step });
      this.advance();
    }
    return due;
  }

  private advance(): void {
    this.nextTime += this.stepSeconds;
    this.nextStep += 1;
  }
}
