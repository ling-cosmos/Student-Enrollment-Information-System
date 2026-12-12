import { useEffect, useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff, X } from "lucide-react";
import { supabase } from "./lib";

export function PasswordField({
  label,
  name,
  current = false,
  error,
  onInput,
}: {
  label: string;
  name: string;
  current?: boolean;
  error?: string;
  onInput?: () => void;
}) {
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <div className="secret-field">
      <label htmlFor={name}>{label}</label>
      <div>
        <input
          id={name}
          name={name}
          type={shown ? "text" : "password"}
          autoComplete={current ? "current-password" : "new-password"}
          minLength={current ? undefined : 8}
          placeholder={label}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? name + "-error" : undefined}
          onInput={onInput}
        />
        <button
          type="button"
          aria-label={(shown ? "Hide " : "Show ") + label.toLowerCase()}
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
        >
          <Icon size={18} aria-hidden="true" />
        </button>
      </div>
      {error && (
        <small className="field-error" id={name + "-error"}>
          {error}
        </small>
      )}
    </div>
  );
}

export function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  useEffect(() => {
    if (done) {
      const timer = window.setTimeout(onClose, 1200);
      return () => clearTimeout(timer);
    }
  }, [done, onClose]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const password = String(values.get("password"));
    if (password !== values.get("confirm")) {
      setError("Passwords do not match.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      const email = data.session?.user.email;
      if (sessionError || !email) throw new Error("Please sign in again.");
      const current = String(values.get("current"));
      const verification = await supabase.auth.signInWithPassword({ email, password: current });
      if (verification.error) throw verification.error;
      const result = await supabase.auth.updateUser({ password, current_password: current });
      if (result.error) throw result.error;
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to change password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="seis-dialog" aria-labelledby="password-title" onCancel={onClose}>
      <header>
        <h2 id="password-title">Change password</h2>
        <button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      </header>
      <form onSubmit={submit} className="form-stack">
        <PasswordField label="Current password" name="current" current />
        <PasswordField label="New password" name="password" />
        <PasswordField label="Confirm new password" name="confirm" />
        {error && (
          <p className="alert error" role="alert">
            {error}
          </p>
        )}
        {done && (
          <p className="alert success" role="status">
            Password updated successfully.
          </p>
        )}
        <button type="submit" className="button primary" disabled={busy || done}>
          {busy ? "Updating..." : "Update password"}
        </button>
      </form>
    </dialog>
  );
}
