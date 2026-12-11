import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { api } from '../../lib/api';
import { passwordChecks } from '../../lib/password';
import { isEmailStep, setPasswordFailure, type EmailStep, type LauncherAnswer } from '../../lib/auth';
import { BackAction, SplitHeading, SplitLabel, SplitNotice, Strong, splitButton } from './AuthSplit';
import { MatchLine, PasswordRules } from './ForgotPassword';
import { PasswordInput } from './PasswordInput';

type SetPasswordStepProps = {
  email: string;
  /** The temporary password just typed on the sign in form; kept in component state only. */
  temporaryPassword: string;
  onSignedIn: (answer: LauncherAnswer) => void;
  /** An admin account still confirms the sign in with an emailed code. */
  onEmailStep: (step: EmailStep) => void;
  onBack: (message?: string) => void;
};

/**
 * The first sign in with a temporary password: nothing else is reachable until the person sets
 * their own (welinc-auth makes no session before that). Saving signs them in.
 */
export default function SetPasswordStep({ email, temporaryPassword, onSignedIn, onEmailStep, onBack }: SetPasswordStepProps) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const unmet = passwordChecks(newPassword.trim()).find((check) => !check.met);
    if (unmet) {
      setError(unmet.fix);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("The two passwords don't match.");
      return;
    }
    setError('');
    setSaving(true);
    try {
      const { data } = await api.post<LauncherAnswer | EmailStep>('/auth/login/set-password', {
        email,
        temporaryPassword,
        newPassword,
      });
      if (isEmailStep(data)) {
        onEmailStep(data);
        return;
      }
      onSignedIn(data);
    } catch (err) {
      const failure = setPasswordFailure(err);
      if (failure.backToSignIn) {
        onBack(failure.message);
        return;
      }
      setError(failure.message);
      setSaving(false);
    }
  };

  return (
    <>
      <BackAction onClick={() => onBack()}>Use a different account</BackAction>
      <SplitHeading title="Set your password">
        You signed in with a temporary password for <Strong>{email}</Strong>. Choose your own password to continue.
      </SplitHeading>
      {error && (
        <SplitNotice tone="error">
          <p>{error}</p>
        </SplitNotice>
      )}
      <form onSubmit={save} className="flex flex-col gap-4">
        <div>
          <SplitLabel htmlFor="set-new-password">New password</SplitLabel>
          <PasswordInput
            id="set-new-password"
            value={newPassword}
            onChange={setNewPassword}
            autoComplete="new-password"
            describedBy="set-password-rules"
          />
        </div>
        <PasswordRules id="set-password-rules" password={newPassword.trim()} />
        <div>
          <SplitLabel htmlFor="set-confirm-password">Confirm new password</SplitLabel>
          <PasswordInput
            id="set-confirm-password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            autoComplete="new-password"
            describedBy="set-password-match"
          />
          <MatchLine id="set-password-match" password={newPassword} confirm={confirmPassword} />
        </div>
        <Button id="set-password-submit" type="submit" loading={saving} className={splitButton}>
          {saving ? 'Saving' : 'Save and sign in'}
        </Button>
      </form>
    </>
  );
}
