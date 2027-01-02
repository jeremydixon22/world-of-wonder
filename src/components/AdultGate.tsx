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
        <div className="adult-gate-art" aria-hidden="true">
          <img
            src="/brand/wow-hero-lockup.jpg"
            alt=""
            className="adult-gate-hero-img"
          />
          <div className="adult-gate-mist" />
        </div>

        <div className="adult-gate-clouds">
          <h1 id="adult-gate-title" className="sr-only">
            World of Wonder
          </h1>

          {declined ? (
            <p className="adult-gate-declined" role="status">
              World of Wonder is only for adults aged 18 or over, so the studio
              can&rsquo;t be opened.
            </p>
          ) : (
            <>
              <p className="adult-gate-lead">{ADULTS_ONLY_LINE}</p>
              <p className="adult-gate-copy">{OPERATOR_AGE_NOTICE}</p>
              <div className="adult-gate-actions">
                <button
                  type="button"
                  className="adult-gate-yes"
                  onClick={confirm}
                >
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

          <p className="adult-gate-fineprint">
            Why 18+? This studio is powered by Google&rsquo;s Gemini AI APIs,
            whose Terms of Service prohibit direct use by individuals under 18
            and are not intended for use by children.
          </p>
        </div>
      </section>
    </main>
  );
}
