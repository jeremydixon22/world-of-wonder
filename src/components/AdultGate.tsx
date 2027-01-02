import { useState, type ReactNode } from "react";
import { ADULTS_ONLY_LINE, OPERATOR_AGE_NOTICE } from "../../shared/principles";

const STORAGE_KEY = "wow_adult_confirmed";

// Session-scoped, so a shared computer asks again after the tab is closed.
function readConfirmed(): boolean {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) === "yes";
  } catch {
    return false;
  }
}

/** The studio is not mounted until the operator confirms they are an adult. */
export function AdultGate({ children }: { children: ReactNode }) {
  const [confirmed, setConfirmed] = useState(readConfirmed);
  const [declined, setDeclined] = useState(false);

  if (confirmed) return <>{children}</>;

  const confirm = () => {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, "yes");
    } catch {
      // Storage blocked: the confirmation lasts until the page is reloaded
    }
    setConfirmed(true);
  };

  return (
    <main className="adult-gate">
      <section className="adult-gate-card" aria-labelledby="adult-gate-title">
        <img src="/brand/wow-emblem-512.png" alt="" width={72} height={72} />
        <h1 id="adult-gate-title">World of Wonder</h1>
        {declined ? (
          <p role="status">
            World of Wonder is only for adults aged 18 or over, so the studio
            can&rsquo;t be opened.
          </p>
        ) : (
          <>
            <p className="adult-gate-lead">{ADULTS_ONLY_LINE}</p>
            <p>{OPERATOR_AGE_NOTICE}</p>
            <div className="adult-gate-actions">
              <button type="button" className="adult-gate-yes" onClick={confirm}>
                I am 18 or over
              </button>
              <button
                type="button"
                className="adult-gate-no"
                onClick={() => setDeclined(true)}
              >
                I am under 18
              </button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
