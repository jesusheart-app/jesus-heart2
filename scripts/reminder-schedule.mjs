// GitHub이 예약을 하루 몇 번만 실행하는 날이 많아, 아침 8시 이후 첫 실행에서 바로 보냅니다.
const reminderStartHour = 8;

const weekdayNumbers = Object.freeze({
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6
});

const koreanDateTimeFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});

export function koreanDateTime(date = new Date()) {
  const parts = Object.fromEntries(
    koreanDateTimeFormatter.formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value])
  );

  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: weekdayNumbers[parts.weekday],
    hour: Number(parts.hour),
    minute: Number(parts.minute)
  };
}

export function reminderRunState(date = new Date()) {
  const korea = koreanDateTime(date);
  const currentMinutes = korea.hour * 60 + korea.minute;

  if (korea.hour < reminderStartHour) {
    return { ...korea, shouldSend: false, reason: "before-reminder-time" };
  }

  if (korea.weekday === 5 && currentMinutes >= 20 * 60 && currentMinutes < 22 * 60) {
    return { ...korea, shouldSend: false, reason: "friday-quiet-hours" };
  }

  return { ...korea, shouldSend: true, reason: "due" };
}
