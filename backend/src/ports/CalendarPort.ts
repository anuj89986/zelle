export type CalendarEvent = {
  id: string;
  start: string;
  end: string;
  cancel: boolean;
};
export interface CalendarPort {
  sync(token: string, event: CalendarEvent): Promise<void>;
  busy(
    token: string,
    from: string,
    to: string,
  ): Promise<{ start: string; end: string }[]>;
}
