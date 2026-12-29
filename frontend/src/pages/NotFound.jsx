import React from 'react';
import { Link } from 'react-router-dom';
import { Button, Container, Typography } from '@mui/material';

const NotFound = () => (
  <Container maxWidth="md" sx={{ py: 6 }}>
    <Typography variant="h4" component="h1" gutterBottom>Pagina nu există</Typography>
    <Button component={Link} to="/documents" variant="contained">Înapoi la documente</Button>
  </Container>
);

export default NotFound;
