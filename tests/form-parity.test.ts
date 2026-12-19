import { describe, expect, it } from 'vitest';
import { newReport, newDay, validateReport, type Entry, type Report } from '../src/contracts/domain';
import { finalizationIssues } from '../src/contracts/shared/finalization-issues';
import { inspectionIssues } from '../src/brlift/inspectionValidation';
import { createInspection, createInitialDocumentFields, withInitialDocumentFields } from '../src/features/inspections/domain/inspectionFactory';
import { isAccordionPathOpen, toggleAccordionPath } from '../src/brlift/MobileAccordion';
import { getInspectionProgress } from '../src/features/inspections/services/progressService';
import { normalizeInspectionResult, documentFields } from '../src/contracts/shared/inspection-template';

const report = (): Entry => ({ id: 'r', kind: 'reports', number: '123', clientId: 'c', technicianId: 't', equipmentId: 'e', date: '', status: 'draft', payload: { ...newReport(), formRevision: 2 }, version: 0, createdAt: '2026-11-25T10:00:00Z', updatedAt: '2026-11-25T10:00:00Z' });
function completeInspection() {
  const inspection = createInspection();
  inspection.documentFields['000'] = '123';
  inspection.documentFields['011'] = 'Aprovada';
  inspection.technicianSignature = { uri: 'file:///tecnico.png' };
  inspection.clientSignature = { uri: 'file:///cliente.png' };
  inspection.sections.forEach((section) => section.items.forEach((item) => { item.situation = 'A'; }));
  return inspection;
}
const meta = { clientId: 'c', technicianId: 't', equipmentId: 'e' };

describe('contrato dos formulários web/mobile', () => {
  it('grupos nascem fechados, abrem só uma ramificação e fecham descendentes junto com o pai', () => {
    expect(isAccordionPathOpen([], ['A'])).toBe(false);
    expect(toggleAccordionPath([], ['A'])).toEqual(['A']);
    const first = ['B', 'secao-1', 'item-1'];
    const second = toggleAccordionPath(first, ['B', 'secao-2']);
    expect(second).toEqual(['B', 'secao-2']);
    expect(isAccordionPathOpen(second, first)).toBe(false);
    expect(toggleAccordionPath(second, ['B'])).toEqual([]);
    expect(toggleAccordionPath(first, ['schedule'])).toEqual(['schedule']);
  });
  it('novas inspeções têm os mesmos valores vazios do web, sem OS, datas ou equipamento inventados', () => {
    expect(createInitialDocumentFields()).toEqual(Object.fromEntries(documentFields.map((field) => [field.key, field.defaultValue || ''])));
    const inspection = createInspection();
    expect(inspection.documentFields['000']).toBe('');
    expect(inspection.days).toEqual([]);
  });
  it('datas e leituras opcionais não impedem finalizar, como no web', () => {
    expect(inspectionIssues(completeInspection(), meta)).toEqual([]);
  });
  it('placa/frota combinadas de registros antigos não são escondidas por defaults novos', () => {
    const saved = { '008': 'PLACA ANTIGA / FROTA', '010': '25/11/2020' };
    const fields = withInitialDocumentFields(saved);
    expect(fields['008']).toBe(saved['008']);
    expect(fields['010']).toBe(saved['010']);
    expect('equipmentPlate' in fields).toBe(false);
    expect('equipmentFleet' in fields).toBe(false);
    expect(withInitialDocumentFields({ ...saved, equipmentPlate: 'ABC1234', equipmentFleet: 'F1' }).equipmentPlate).toBe('ABC1234');
    expect(saved).toEqual({ '008': 'PLACA ANTIGA / FROTA', '010': '25/11/2020' });
  });
  it('datas e leituras inválidas continuam bloqueadas e direcionam ao mesmo grupo', () => {
    const inspection = completeInspection();
    inspection.documentFields['010'] = '31/02/2026';
    inspection.documentFields['007'] = '-1';
    const issues = inspectionIssues(inspection, meta);
    expect(issues).toContainEqual(expect.objectContaining({ key: '010', path: ['A'], section: 'A' }));
    expect(issues).toContainEqual(expect.objectContaining({ key: '007', path: ['A'] }));
  });
  it('resultado e assinaturas são da finalização; checklist tem somente A/B/C/D', () => {
    const inspection = completeInspection();
    inspection.documentFields['011'] = '';
    inspection.sections[0].items[0].situation = 'X' as 'A';
    const issues = inspectionIssues(inspection, meta);
    expect(issues).toContainEqual(expect.objectContaining({ key: '011', path: ['C'] }));
    expect(issues).toContainEqual(expect.objectContaining({ key: 'item.' + inspection.sections[0].items[0].id, path: ['B', inspection.sections[0].id, inspection.sections[0].items[0].id] }));
    expect(getInspectionProgress(inspection).completed).toBe(getInspectionProgress(inspection).total - 1);
  });
  it('valores históricos de resultado são exibidos no vocabulário atual sem regravar a evidência', () => {
    const inspection = completeInspection();
    inspection.documentFields['011'] = 'Aprovado com recomendações';
    const before = JSON.stringify(inspection);
    expect(normalizeInspectionResult(inspection.documentFields['011'])).toBe('Aprovada');
    expect(inspectionIssues(inspection, meta)).toEqual([]);
    expect(JSON.stringify(inspection)).toBe(before);
    expect(normalizeInspectionResult('Não aprovado')).toBe('Rejeitada');
  });
  it('relatório exige profissional/cobrança sem impor função Técnico e usa os caminhos do web', () => {
    const entry = report();
    entry.payload.primaryTechnicianRole = 'auxiliary';
    entry.payload.primaryTechnicianCharged = 'Sim';
    expect(finalizationIssues(entry).filter((issue) => issue.key.startsWith('team.'))).toEqual([]);
    entry.payload.primaryTechnicianCharged = '';
    expect(finalizationIssues(entry)).toContainEqual(expect.objectContaining({ key: 'team.0.charged', path: ['A', 'team', 'tech-0'] }));
  });
  it('finaliza relatório histórico sem exigir confirmação obsoleta de envio de fotos', () => {
    const saved: Report = {
      ...newReport(),
      equipment: { type: 'Guindaste', brand: 'Teste', model: 'Modelo', serial: 'S1' },
      reasons: [{ id: 'reason', description: 'Motivo antigo', pending: '', services: [
        { id: 'service-1', description: 'Primeiro serviço', notes: 'Nota preservada', photos: [] },
        { id: 'service-2', description: 'Segundo serviço', notes: '', photos: [] },
      ] }],
      concluded: 'Sim',
      released: 'Sim',
      technicianSignature: { uri: 'file:///tecnico.png', name: 'tecnico.png' },
      clientSignature: { uri: 'file:///cliente.png', name: 'cliente.png' },
    };
    const before = JSON.stringify(saved);
    expect(() => validateReport(saved, true)).not.toThrow();
    expect(JSON.stringify(saved)).toBe(before);
    expect(() => validateReport({ ...saved, formRevision: 2 }, true)).toThrow('um único serviço');
  });
  it('cronograma aponta hora, pausa e KM no mesmo período e não aceita virada do dia', () => {
    const entry = report();
    entry.payload.days = [{ ...newDay('day'), date: '2026-11-25', periods: [{ id: 'p', kind: 'work', start: '03:30', end: '01:00', pauseMinutes: '9000', odometerStart: '100', odometerEnd: '5' }] }];
    const issues = finalizationIssues(entry);
    expect(issues).toContainEqual(expect.objectContaining({ key: 'period.day.p.end', path: ['E', 'day', 'periods-work', 'p'] }));
    expect(issues).toContainEqual(expect.objectContaining({ key: 'period.day.p.odometerEnd' }));
  });
});
