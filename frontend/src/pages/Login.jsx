import React, { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Alert, Button, Container, Paper, Stack, TextField, Typography } from '@mui/material';
import { useAuth } from '../AuthContext';

const Login = () => {
  const { user, login } = useAuth();
  const [form, setForm] = useState({ organization: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/documents" replace />;
  }

  const submit = async (event) => {
    event.preventDefault();
    setIsSubmitting(true);
    setError('');
    try {
      await login(form.organization, form.email, form.password);
    } catch (loginError) {
      setError(loginError.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Container maxWidth="xs" sx={{ py: 8 }}>
      <Paper variant="outlined" sx={{ p: 4 }}>
        <Stack spacing={3} component="form" onSubmit={submit}>
          <Typography variant="h4" component="h1">Autentificare</Typography>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            required
            label="Organizație (cod)"
            helperText="De exemplu: alpha"
            value={form.organization}
            onChange={(event) => setForm({ ...form, organization: event.target.value })}
            autoFocus
          />
          <TextField
            required
            type="email"
            label="Email"
            autoComplete="username"
            value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })}
          />
          <TextField
            required
            type="password"
            label="Parolă"
            autoComplete="current-password"
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
          />
          <Button type="submit" variant="contained" disabled={isSubmitting}>
            {isSubmitting ? 'Se autentifică…' : 'Intră în cont'}
          </Button>
        </Stack>
      </Paper>
    </Container>
  );
};

export default Login;
