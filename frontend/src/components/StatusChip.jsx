import React from 'react';
import { Chip } from '@mui/material';
import { SCAN_COLORS, SCAN_LABELS, STATUS_COLORS, STATUS_LABELS } from '../format';

export const StatusChip = ({ status }) => (
  <Chip size="small" color={STATUS_COLORS[status] || 'default'} label={STATUS_LABELS[status] || status} />
);

export const ScanChip = ({ status }) => (
  <Chip size="small" variant="outlined" color={SCAN_COLORS[status] || 'default'} label={SCAN_LABELS[status] || status} />
);
