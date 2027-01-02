import { useEffect, useState, type FormEvent } from "react";
import { Lock } from "lucide-react";
import { fetchDeviceLock, lockDevice, unlockDevice } from "../lib/api";

const PIN_PROPS = {
  type: "password",
  inputMode: "numeric",
  autoComplete: "off",
  pattern: "[0-9]{6,12}",
  minLength: 6,
  maxLength: 12,
  required: true,
  className: "pin-input",
} as const;

/** Lets an adult restrict this browser to KidZone before handing it over. */
export function DeviceLockPanel() {
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pin !== again) {
      setError("Those PINs do not match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { kidzoneUrl } = await lockDevice(pin);
      // The next adult to unlock this browser confirms their age again
      window.sessionStorage.clear();
      window.location.replace(kidzoneUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not lock this device.");
      setBusy(false);
    }
  };

  return (
    <section className="drawer-section device-lock-panel">
      <h4>
        <Lock size={14} /> Lock This Device to KidZone
      </h4>
      <p>
        Opening the studio in this browser will lead to KidZone until your PIN
        is entered. Other browsers, private windows, and clearing site data are
        not covered, so use the device&rsquo;s own parental controls as well.
      </p>
      <form onSubmit={submit}>
        <label>
          <span>PIN (6 to 12 digits)</span>
          <input
            {...PIN_PROPS}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
        </label>
        <label>
          <span>Repeat PIN</span>
          <input
            {...PIN_PROPS}
            value={again}
            onChange={(e) => setAgain(e.target.value)}
          />
        </label>
        {error && (
          <p className="inline-err-small" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="share-kidzone-btn" disabled={busy}>
          {busy ? "Locking…" : "Lock and open KidZone"}
        </button>
      </form>
    </section>
  );
}

/** The adult's way back in, at /unlock on the studio site. */
export function UnlockPage() {
  const [locked, setLocked] = useState<boolean | null>(null);
  const [kidzoneUrl, setKidzoneUrl] = useState("/");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = "Unlock This Device — World of Wonder";
    fetchDeviceLock()
      .then((lock) => {
        setLocked(lock.locked);
        setKidzoneUrl(lock.kidzoneUrl);
      })
      .catch(() => setLocked(true));
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await unlockDevice(pin);
      window.location.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unlock this device.");
      setPin("");
      setBusy(false);
    }
  };

  return (
    <main className="kidzone-shell">
      <div className="kidzone-empty-card unlock-card">
        <div className="kidzone-empty-body">
          <h1>{locked === false ? "This Device Is Not Locked" : "For Grown-Ups"}</h1>
          {locked === false ? (
            <p>
              <a href="/">Open the studio</a>
            </p>
          ) : (
            <form onSubmit={submit} className="device-lock-panel">
              <p>Enter the PIN to unlock the presenter studio.</p>
              <label>
                <span>PIN</span>
                <input
                  {...PIN_PROPS}
                  autoFocus
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                />
              </label>
              {error && (
                <p className="inline-err-small" role="alert">
                  {error}
                </p>
              )}
              <button
                type="submit"
                className="share-kidzone-btn"
                disabled={busy || locked === null}
              >
                Unlock
              </button>
              <p>
                <a href={kidzoneUrl}>Back to KidZone</a>
              </p>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
