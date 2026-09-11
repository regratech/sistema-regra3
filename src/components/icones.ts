import { createLucideIcon } from 'lucide-react';

// Pilha de documentos com checklist e engrenagem: o ícone escolhido para
// "Editar ações de vendas". Não existe no Lucide, então foi desenhado na mesma
// grade (24 x 24, traço 2) para ficar igual aos outros ícones do menu.
export const DocumentosComEngrenagem = createLucideIcon('DocumentosComEngrenagem', [
  // As duas folhas de trás aparecem só pela borda de cima e da esquerda.
  ['path', { d: 'M2 15V3a1 1 0 0 1 1-1h11', key: 'folha-2' }],
  ['path', { d: 'M5 18V6a1 1 0 0 1 1-1h11', key: 'folha-1' }],
  // Folha da frente, aberta no canto onde fica a engrenagem.
  ['path', { d: 'M13.5 22H9a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v4', key: 'frente' }],
  ['path', { d: 'm10.5 12 1 1 2-2', key: 'check-1' }],
  ['path', { d: 'M15.5 12H18', key: 'linha-1' }],
  ['path', { d: 'm10.5 17 1 1 2-2', key: 'check-2' }],
  // Engrenagem: mesmo desenho de dentes do FileCog do Lucide, um pouco menor.
  ['circle', { cx: '19', cy: '19', r: '2.5', key: 'engrenagem' }],
  ['path', { d: 'M16.7 18.1 15.9 17.75', key: 'dente-1' }],
  ['path', { d: 'M16.7 19.9 15.9 20.25', key: 'dente-2' }],
  ['path', { d: 'M18.1 16.7 17.75 15.9', key: 'dente-3' }],
  ['path', { d: 'M18.1 21.3 17.75 22.1', key: 'dente-4' }],
  ['path', { d: 'M20.25 15.9 19.9 16.7', key: 'dente-5' }],
  ['path', { d: 'M20.25 22.1 19.9 21.3', key: 'dente-6' }],
  ['path', { d: 'M22.1 17.75 21.3 18.1', key: 'dente-7' }],
  ['path', { d: 'M22.1 20.25 21.3 19.9', key: 'dente-8' }],
]);
