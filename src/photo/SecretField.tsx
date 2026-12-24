import TextField from '@mui/material/TextField';

interface SecretFieldProps {
  readonly label: string;
  readonly value: string;
  readonly help: string;
  readonly error: string | null;
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
}

/**
 * A field for a key that must not stay in this browser. `new-password` keeps browsers from filling in a password they
 * have saved for this site (they ignore `off` in password fields); the data attributes ask the common password managers
 * to leave the field alone.
 */
export function SecretField({ label, value, help, error, disabled, onChange }: SecretFieldProps) {
  return (
    <TextField
      autoFocus
      fullWidth
      type="password"
      autoComplete="new-password"
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      error={error !== null}
      helperText={error ?? help}
      disabled={disabled}
      slotProps={{
        htmlInput: { spellCheck: false, autoCapitalize: 'off', 'data-1p-ignore': true, 'data-lpignore': 'true', 'data-bwignore': true },
      }}
    />
  );
}
