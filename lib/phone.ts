/** What the Android app adds to the page. See mobile/android/.../PulsarPlugin.java. */
type Phone = {
  /** Saves a stored file in Downloads. */
  download(options: { path: string; name: string }): Promise<void>;
  /** Asks once whether Pulsar may send notifications. */
  allowNotifications(): Promise<void>;
};

/** Undefined in a browser. */
export const phone = () =>
  (window as { Capacitor?: { Plugins?: { Pulsar?: Phone } } }).Capacitor?.Plugins?.Pulsar;
