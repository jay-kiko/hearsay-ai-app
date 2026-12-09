import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Running } from './Running';
import type { Persona } from '../types';

const PERSONA: Persona = {
  id: 'p1', title: 'Test Persona', desc: '', role: '', pains: '', criteria: '', selected: true, expanded: false, initials: 'TP',
};

const props = (runProgress: number) => ({
  brand: 'Acme', personas: [PERSONA], runStatuses: {}, runProgress, eta: null, error: null, onBack: () => {},
});

describe('Running', () => {
  it('shows progress while personas are being answered', () => {
    render(<Running {...props(40)} />);
    expect(screen.getByText('Analyzing Acme')).toBeInTheDocument();
    expect(screen.getByText('40% complete')).toBeInTheDocument();
  });

  it('says the report is being built once every persona is answered', () => {
    render(<Running {...props(100)} />);
    expect(screen.getByText('Building your report')).toBeInTheDocument();
    expect(screen.getByText('All personas answered')).toBeInTheDocument();
    expect(screen.getByText('Finishing up…')).toBeInTheDocument();
    expect(screen.queryByText('100% complete')).not.toBeInTheDocument();
  });
});
