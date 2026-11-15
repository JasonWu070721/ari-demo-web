import { localDate, shiftDate } from "./format";

export function dateBounds(interval: string, from: string, to: string) {
  const today = localDate();
  const now = new Date(`${today}T12:00:00`);
  const monday = shiftDate(today, -((now.getDay() + 6) % 7));
  switch (interval) {
    case "Last 7 Days":
      return [shiftDate(today, -6), today];
    case "Last 30 Days":
      return [shiftDate(today, -29), today];
    case "This Week":
      return [monday, shiftDate(monday, 6)];
    case "Last Week":
      return [shiftDate(monday, -7), shiftDate(monday, -1)];
    case "This Month":
      return [
        today.slice(0, 7) + "-01",
        localDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
      ];
    case "Last Month":
      return [
        localDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
        localDate(new Date(now.getFullYear(), now.getMonth(), 0)),
      ];
    case "This Year":
      return [today.slice(0, 4) + "-01-01", today.slice(0, 4) + "-12-31"];
    case "Last Year":
      return [
        `${now.getFullYear() - 1}-01-01`,
        `${now.getFullYear() - 1}-12-31`,
      ];
    case "Last 90 Days":
      return [shiftDate(today, -89), today];
    case "Today":
      return [today, today];
    case "Tomorrow":
      return [shiftDate(today, 1), shiftDate(today, 1)];
    case "Next 7 Days":
      return [today, shiftDate(today, 6)];
    case "Next 30 Days":
      return [today, shiftDate(today, 29)];
    case "All upcoming":
      return [today, ""];
    case "Custom":
      return [from, to];
    default:
      return ["", ""];
  }
}
