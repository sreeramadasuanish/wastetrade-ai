import { translate as ui, useLanguage } from '../i18n/locale';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, Card, FormField, InlineAlert, fieldInputClass } from '../components';
import { useAuth } from '../context/AuthContext';
import { extractErrorMessage, extractFieldErrors } from '../services/api';

interface LocationState {
  from?: { pathname?: string };
  email?: string;
}

export function LoginPage() {
  useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();
  const state = (location.state as LocationState | null) ?? null;

  const [email, setEmail] = useState(state?.email ?? '');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const errors: Record<string, string> = {};
    if (!email.trim()) {
      errors.email = 'Email is required.';
    }
    if (!password) {
      errors.password = 'Password is required.';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError('Please correct the highlighted fields and try again.');
      return;
    }

    setSubmitting(true);
    setFieldErrors({});
    setFormError(null);
    try {
      await login({ email: email.trim(), password });
      const redirectTo = state?.from?.pathname || '/';
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setFieldErrors(extractFieldErrors(err));
      setFormError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="p-6 sm:p-8">
      <div className="mb-6">
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-ink">
          {ui("Sign in")}
        </h1>
        <p className="mt-1.5 text-sm text-secondary">
          {ui("Access your WasteTrade AI business account.")}
        </p>
      </div>

      <div className="space-y-4">
        {formError && (
          <InlineAlert tone="error" title={ui("Could not sign in")}>
            {ui(formError)}
          </InlineAlert>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <FormField id="login-email" label={ui("Work email")} required error={fieldErrors.email}>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
              placeholder={ui("name@company.com")}
              className={fieldInputClass}
            />
          </FormField>

          <FormField id="login-password" label={ui("Password")} required error={fieldErrors.password}>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
              className={fieldInputClass}
            />
          </FormField>

          <Button type="submit" isLoading={submitting} className="w-full">
            {ui("Sign in")}
          </Button>
        </form>

        <p className="pt-2 text-center text-sm text-secondary">
          {ui("New to WasteTrade AI?")}{' '}
          <Link to="/register" className="font-medium text-forest hover:underline">
            {ui("Register your business")}
          </Link>
        </p>
      </div>
    </Card>
  );
}
