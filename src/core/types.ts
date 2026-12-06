import type { ISODate } from './dates.js';

export type Phase = 'base' | 'build' | 'peak' | 'taper';

export type WorkoutKind =
  | 'recovery'
  | 'endurance'
  | 'long'
  | 'tempo'
  | 'sweetspot'
  | 'threshold'
  | 'vo2max'
  | 'openers'
  | 'event';

export type WorkoutStatus = 'planned' | 'done' | 'skipped';

/** All powers are fractions of FTP (0.75 = 75% FTP), which is how .zwo stores them. */
export type Segment =
  | { type: 'warmup' | 'cooldown'; durationSec: number; from: number; to: number }
  | { type: 'steady'; durationSec: number; power: number }
  | { type: 'intervals'; repeat: number; onSec: number; offSec: number; onPower: number; offPower: number };

export interface Workout {
  /** Unique within a plan: one workout per calendar day. */
  id: string;
  date: ISODate;
  kind: WorkoutKind;
  title: string;
  phase: Phase;
  status: WorkoutStatus;
  durationMin: number;
  /** Rough Training Stress Score estimate. */
  tss: number;
  segments: Segment[];
  /** Set when the re-planner moved this workout from another day. */
  movedFrom?: ISODate;
  /** Set when the re-planner replaced a harder workout with this easier one. */
  downgradedFrom?: WorkoutKind;
}

export interface AthleteProfile {
  ftp: number;
  weeklyHours: number;
  /** Days the athlete can ride, Monday = 0 ... Sunday = 6. */
  availableDays: number[];
  /** Preferred day for the long ride; must be one of `availableDays`. */
  longRideDay: number;
}

export interface PlanWeek {
  index: number;
  /** Monday of the week. */
  start: ISODate;
  phase: Phase;
  isRecovery: boolean;
  targetMinutes: number;
}

export interface Plan {
  startDate: ISODate;
  eventDate: ISODate;
  eventName: string;
  profile: AthleteProfile;
  weeks: PlanWeek[];
  /** Sorted by date. */
  workouts: Workout[];
}

export interface PlanRequest {
  profile: AthleteProfile;
  eventDate: ISODate;
  eventName: string;
  /** First day plan may use (normally "today"). */
  startDate: ISODate;
}

export type ReplanChange =
  | { type: 'moved'; from: ISODate; to: ISODate; kind: WorkoutKind; reason: string }
  | { type: 'downgraded'; from: ISODate; to: ISODate; kind: WorkoutKind; newKind: WorkoutKind; reason: string }
  | { type: 'dropped'; from: ISODate; kind: WorkoutKind; reason: string };
