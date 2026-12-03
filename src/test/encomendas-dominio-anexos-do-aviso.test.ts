import { describe, expect, it } from 'vitest';
import {
  anexosDoAviso,
  LIMITES_DOS_ANEXOS,
  linkConferido,
  MENSAGEM_TAMANHO_DA_FOTO_DO_AVISO,
  MENSAGEM_TAMANHO_DO_ARQUIVO_DO_AVISO,
  MENSAGEM_TAMANHO_DO_VIDEO_DO_AVISO,
  MENSAGEM_TIPO_DO_ANEXO,
  recusaDoArquivoDoAnexo,
  rotuloDoLink,
  tipoDoAnexoPeloArquivo,
} from '@/encomendas/dominio/anexos-do-aviso';

const MB = 1024 * 1024;

describe('anexos dos avisos', () => {
  it('os limites de sempre: foto 1 MB, vídeo 20 MB, PDF 2 MB; o tipo do arquivo precisa ser o do anexo', () => {
    expect(tipoDoAnexoPeloArquivo('image/webp')).toBe('foto');
    expect(tipoDoAnexoPeloArquivo('video/mp4')).toBe('video');
    expect(tipoDoAnexoPeloArquivo('application/pdf')).toBe('arquivo');
    expect(tipoDoAnexoPeloArquivo('application/zip')).toBeUndefined();
    expect(recusaDoArquivoDoAnexo('foto', 'image/jpeg', MB)).toBe('');
    expect(recusaDoArquivoDoAnexo('foto', 'image/jpeg', MB + 1)).toBe(MENSAGEM_TAMANHO_DA_FOTO_DO_AVISO);
    expect(recusaDoArquivoDoAnexo('video', 'video/webm', 20 * MB + 1)).toBe(MENSAGEM_TAMANHO_DO_VIDEO_DO_AVISO);
    expect(recusaDoArquivoDoAnexo('arquivo', 'application/pdf', 2 * MB + 1)).toBe(MENSAGEM_TAMANHO_DO_ARQUIVO_DO_AVISO);
    expect(recusaDoArquivoDoAnexo('foto', 'application/pdf', 10)).toBe(MENSAGEM_TIPO_DO_ANEXO);
    expect(LIMITES_DOS_ANEXOS).toBe('Até 5 anexos: fotos de até 1 MB (as grandes são reduzidas), vídeos de até 20 MB, PDF de até 2 MB e links.');
  });

  it('o link: só http:// e https://, sem usuário e senha', () => {
    expect(linkConferido(' https://festasalva.com.br/natal ')).toBe('https://festasalva.com.br/natal');
    expect(linkConferido('http://exemplo.com')).toBe('http://exemplo.com/');
    expect(linkConferido('javascript:alert(1)')).toBeUndefined();
    expect(linkConferido('ftp://exemplo.com')).toBeUndefined();
    expect(linkConferido('exemplo.com')).toBeUndefined();
    expect(linkConferido('https://eu:senha@exemplo.com')).toBeUndefined();
    expect(linkConferido(`https://exemplo.com/${'a'.repeat(600)}`)).toBeUndefined();
  });

  it('os anexos guardados: os conhecidos; o link estragado fica de fora; o aviso antigo não tem nenhum', () => {
    expect(anexosDoAviso({})).toEqual([]);
    const anexos = [
      { id: 'a', tipo: 'foto', mime: 'image/webp', tamanho: 10 },
      { id: 'b', tipo: 'link', url: 'javascript:alert(1)' },
      { id: 'c', tipo: 'link', url: 'https://exemplo.com/' },
      { id: 'd', tipo: 'outro' },
    ];
    expect(anexosDoAviso({ anexos }).map((a) => a.id)).toEqual(['a', 'c']);
  });

  it('o texto do botão do link: o nome escrito ou o site', () => {
    expect(rotuloDoLink({ nome: 'Ver o catálogo', url: 'https://exemplo.com/' })).toBe('Ver o catálogo');
    expect(rotuloDoLink({ url: 'https://www.festasalva.com.br/natal' })).toBe('festasalva.com.br');
  });
});
