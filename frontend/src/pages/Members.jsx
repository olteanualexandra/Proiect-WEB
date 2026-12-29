import React, { useCallback, useEffect, useState } from 'react';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import {
  Alert,
  Button,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography
} from '@mui/material';
import { api, errorMessage } from '../api';
import { useAuth } from '../AuthContext';

const emptyMember = { email: '', nume: '', prenume: '', password: '', role: 'member' };

const Members = () => {
  const { user, isAdmin } = useAuth();
  const [members, setMembers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [draft, setDraft] = useState(emptyMember);
  const [dialogError, setDialogError] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await api.get('/members');
      setMembers(response.data.data);
      setError('');
    } catch (requestError) {
      setError(errorMessage(requestError, 'Nu s-au putut încărca membrii.'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const run = async (action, fallback) => {
    setError('');
    try {
      await action();
      await load();
    } catch (requestError) {
      setError(errorMessage(requestError, fallback));
    }
  };

  const create = async (event) => {
    event.preventDefault();
    setDialogError('');
    try {
      await api.post('/members', draft);
      setDialogOpen(false);
      setDraft(emptyMember);
      await load();
    } catch (requestError) {
      setDialogError(errorMessage(requestError, 'Nu s-a putut crea membrul.'));
    }
  };

  return (
    <Container maxWidth="md" sx={{ py: 5 }}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h4" component="h1">Membri</Typography>
        {isAdmin && (
          <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setDialogOpen(true)}>Adaugă membru</Button>
        )}
      </Stack>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {isLoading ? (
        <CircularProgress aria-label="Se încarcă membrii" />
      ) : (
        <TableContainer component={Paper} variant="outlined">
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Nume</TableCell>
                <TableCell>Email</TableCell>
                <TableCell>Rol</TableCell>
                {isAdmin && <TableCell align="right">Acțiuni</TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {members.map((member) => (
                <TableRow key={member.id}>
                  <TableCell>{member.prenume} {member.nume}</TableCell>
                  <TableCell>{member.email}</TableCell>
                  <TableCell>
                    {isAdmin ? (
                      <Select
                        size="small"
                        value={member.role}
                        inputProps={{ 'aria-label': `Rol ${member.email}` }}
                        onChange={(event) => run(() => api.patch(`/members/${member.id}`, { role: event.target.value }), 'Nu s-a putut schimba rolul.')}
                      >
                        <MenuItem value="admin">Administrator</MenuItem>
                        <MenuItem value="member">Membru</MenuItem>
                      </Select>
                    ) : (member.role === 'admin' ? 'Administrator' : 'Membru')}
                  </TableCell>
                  {isAdmin && (
                    <TableCell align="right">
                      <Button
                        size="small"
                        color="error"
                        startIcon={<DeleteOutlinedIcon />}
                        disabled={member.id === user.id}
                        onClick={() => window.confirm(`Ștergi contul ${member.email}?`) && run(() => api.delete(`/members/${member.id}`), 'Nu s-a putut șterge membrul.')}
                      >
                        Șterge
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="sm">
        <form onSubmit={create}>
          <DialogTitle>Adaugă membru</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {dialogError && <Alert severity="error">{dialogError}</Alert>}
              <TextField required type="email" label="Email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} />
              <Stack direction="row" spacing={2}>
                <TextField required fullWidth label="Prenume" value={draft.prenume} onChange={(event) => setDraft({ ...draft, prenume: event.target.value })} />
                <TextField required fullWidth label="Nume" value={draft.nume} onChange={(event) => setDraft({ ...draft, nume: event.target.value })} />
              </Stack>
              <TextField
                required
                type="password"
                label="Parolă inițială"
                helperText="Minim 10 caractere"
                autoComplete="new-password"
                value={draft.password}
                onChange={(event) => setDraft({ ...draft, password: event.target.value })}
              />
              <Select size="small" value={draft.role} inputProps={{ 'aria-label': 'Rol' }} onChange={(event) => setDraft({ ...draft, role: event.target.value })}>
                <MenuItem value="member">Membru</MenuItem>
                <MenuItem value="admin">Administrator</MenuItem>
              </Select>
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button type="button" onClick={() => setDialogOpen(false)}>Anulează</Button>
            <Button type="submit" variant="contained">Creează</Button>
          </DialogActions>
        </form>
      </Dialog>
    </Container>
  );
};

export default Members;
