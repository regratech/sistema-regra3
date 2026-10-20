// A região em que o buffet compra: cidade e estado.
//
// É ela que preenche o preço novo e escolhe a referência de preço da lista. O
// CEP está aqui só para acertar o nome da cidade: "Sao Paulo" e "São Paulo" o
// sistema já trata como a mesma, mas "S. Paulo" não.
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Campo, CampoCep, Grade, Selecao, Texto } from '@/components/crm/Campos';
import { TituloComDica } from '@/components/InfoDica';
import { UFS } from '@/lib/crm';
import { regiaoCompleta, type Regiao } from '@/lib/produtos';

export default function RegiaoDialog({
  aberto, onFechar, regiao, onSalvar, souAdmin,
}: {
  aberto: boolean;
  onFechar: () => void;
  regiao: Regiao | null;
  onSalvar: (r: Regiao) => Promise<void>;
  souAdmin: boolean;
}) {
  const [cep, setCep] = useState('');
  const [cidade, setCidade] = useState('');
  const [uf, setUf] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setCep('');
    setCidade(regiao?.cidade ?? '');
    setUf(regiao?.uf ?? '');
  }, [aberto, regiao]);

  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Salvar só libera preenchido.
  const faltaAlgo = !regiaoCompleta({ cidade: cidade.trim(), uf });

  async function salvar() {
    const nova = { cidade: cidade.trim(), uf };
    if (!regiaoCompleta(nova)) { toast.error('Informe a cidade e o estado.'); return; }
    setSalvando(true);
    try {
      await onSalvar(nova);
      toast.success('Região atualizada.');
      onFechar();
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <TituloComDica
            dica={souAdmin
              ? 'Escolha a região que você quer conferir. A lista passa a mostrar a referência de preço dela.'
              : 'A cidade e o estado em que o buffet compra. O preço de referência vem primeiro do que você pagou, depois da sua cidade, do seu estado e do geral.'}
          >
            Região de compra
          </TituloComDica>
        </DialogHeader>

        <Grade>
          <Campo label="CEP" dica="Preenche a cidade e o estado sozinho" className="col-span-2">
            <CampoCep
              value={cep}
              onChange={setCep}
              onEndereco={(e) => {
                if (e.cidade) setCidade(e.cidade);
                if (e.uf) setUf(e.uf);
              }}
            />
          </Campo>
          <Campo label="Cidade *" falta={!cidade.trim()}>
            <Texto value={cidade} onChange={(e) => setCidade(e.target.value)} maxLength={80} />
          </Campo>
          <Campo label="Estado *" falta={!uf}>
            <Selecao
              value={uf}
              onChange={setUf}
              placeholder="UF"
              busca
              options={UFS.map((u) => ({ value: u, label: u }))}
            />
          </Campo>
        </Grade>

        <DialogFooter>
          <Button variant="ghost" onClick={onFechar}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando || faltaAlgo}
            title={!salvando && faltaAlgo ? 'Preencha os campos com borda vermelha' : undefined}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
