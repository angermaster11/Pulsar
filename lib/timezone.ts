// Browsers still send some time zones by an old name, which not every database
// knows. It would then count the day in UTC.
const RENAMED: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Europe/Kiev": "Europe/Kyiv",
};

export const currentName = (timezone: string) => RENAMED[timezone] ?? timezone;
