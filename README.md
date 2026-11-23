# Configuração compartilhada do OpenCode

## Reinstalação a partir do repositório

Os perfis, instruções, agents, commands, skills, plugins e `cli.json` estão
versionados. Para instalar após clonar, execute **no clone de cada máquina**:

```bash
cd ~/opencode-config
node install.mjs
```

É necessário Node.js 20 ou superior. O instalador detecta macOS ou Linux
(perfil Ubuntu), gera `opencode.jsonc` e cria links em
`${XDG_CONFIG_HOME:-~/.config}/opencode`. Se o clone já for essa pasta, usa os
arquivos diretamente. É possível selecionar explicitamente `node install.mjs macos`
ou `node install.mjs ubuntu`.

O instalador é repetível, mas **não substitui arquivos, links diferentes nem uma
configuração gerada divergente**; ele interrompe e informa o conflito. Preserve
e compare ajustes pessoais antes de qualquer mudança manual. Se atualizou os
perfis e o arquivo gerado já existe, revise eventuais ajustes exclusivos e use
`node apply-mcps.mjs macos` ou `node apply-mcps.mjs ubuntu` no clone; esse
comando substitui o arquivo gerado. Para desfazer uma instalação, remova somente
os links criados depois de conferir seus destinos e preserve arquivos pessoais.

O Git não recria sozinho o ambiente completo:

- Instale o OpenCode e configure autenticação dos providers, como OpenAI, em
  cada instalação quando necessário. Contas, sessões, `service.json`, credenciais
  e chaves SSH não são versionados nem copiados pelo instalador.
- No Ubuntu, mantenha `nvm` com Node `default`, o `mcp-suite` e seu launcher
  compilado, configuração privada do Bitbucket, token privado do Pentest e os
  serviços/coordenador necessários nos caminhos dos perfis. Veja as seções abaixo
  e a documentação do `mcp-suite`; o instalador não provisiona esses serviços.
- No Mac, configure o alias SSH `emfforserver-local` com autenticação não
  interativa para o Ubuntu. Os MCPs remotos dependem do servidor ligado e
  acessível. Se habilitar o REA local, configure também `fnm` e Node `default`.
- Confira `opencode mcp list` e `/mcps`; após alterações, use `/reload` se
  necessário. `connected` confirma a conexão MCP, não a disponibilidade da VPN
  nem a autenticação dos providers.

Teste isolado: `node --test install.test.mjs apply-mcps.test.mjs pentest-http-bridge.test.mjs`.

## Onde configurar

- **Ligar/desligar MCPs no Mac:** edite `configs/mcps-macos.jsonc`.
- **Ligar/desligar MCPs no Ubuntu:** edite `configs/mcps-ubuntu.jsonc`.
- **Comandos e caminhos:** ficam nos perfis `configs/macos.jsonc` e
  `configs/ubuntu.jsonc`.
- **`opencode.jsonc`:** arquivo gerado pelo script. Não edite manualmente.

No arquivo de controles, `true` habilita e `false` desabilita. Por exemplo:

```json
{
  "bitbucket-review": true,
  "bitbucket-review-emfforserver": false,
  "pentest-mcp-emfforserver": true,
  "rea": true,
  "rea-emfforserver": false
}
```

Depois de salvar, execute `node apply-mcps.mjs` neste repositório.
O script detecta Mac/Ubuntu automaticamente e aplica as escolhas; salvar o JSON
sozinho não aplica a mudança. É necessário Node.js 20 ou superior, sem instalar pacotes.
Os MCPs Node do Ubuntu e os MCPs remotos do Mac usam `node-with-nvm.sh`, que carrega o
`nvm` e executa a versão `default` do servidor. Os MCPs Node locais do Mac usam
`fnm exec --using=default`. Após atualizar o Node, selecione a versão desejada
como padrão no gerenciador do respectivo ambiente; não é necessário editar os
perfis por causa da versão.
Ao adicionar um MCP ao perfil, adicione também seu controle booleano.
Credenciais devem continuar nos arquivos `.env` externos, nunca nos perfis.

No Mac, os MCPs com sufixo `emfforserver` usam o servidor via SSH. Bitbucket também
usa o Ubuntu por SSH, mantendo seu nome habitual. No perfil Ubuntu, todos executam
no servidor.

## Laravel Boost por projeto

No macOS, o MCP `laravel-boost` fica ativo na configuração global. Abra o
OpenCode na raiz de uma aplicação com `laravel/boost` já instalado; não é
necessário cadastrar o MCP no projeto. O comando usa o `artisan` dessa aplicação,
desativa o Xdebug apenas no próprio processo e usa `APP_ENV=local` somente
quando não existe `.env` nem `APP_ENV` definido.

Não há ativação condicional por projeto: fora de uma aplicação Laravel ou sem o
pacote instalado, o MCP pode aparecer como `failed`. Para voltar à ativação
somente por projeto, altere `"laravel-boost"` para `false` em
`configs/mcps-macos.jsonc` e execute `node apply-mcps.mjs macos`.

No Ubuntu, o cadastro global permanece desativado por padrão. Para ativar
em um projeto no Ubuntu ou quando o cadastro global estiver desativado:

Na raiz da aplicação (onde fica o `artisan`), confirme que
`composer show laravel/boost` encontra o pacote instalado. Se encontrar, adicione
o bloco abaixo ao `opencode.jsonc` local, preservando as configurações existentes.
Repita a definição completa do servidor, pois a entrada local substitui a global:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "laravel-boost": {
        "type": "local",
        "command": ["php", "artisan", "boost:mcp"],
        "cwd": ".",
        "disabled": false
      }
    }
  }
}
```

Abra o OpenCode na raiz da aplicação e confira `opencode mcp list` ou `/mcps`.
O PHP deve estar no `PATH` do processo OpenCode; o comando roda na máquina onde
o OpenCode executa, sem SSH para outro projeto. Não coloque o bloco em uma
pasta pai compartilhada, pois a configuração pode ser herdada. Se remover o
pacote, remova também a entrada local para voltar ao padrão desativado.

## REA local no Ubuntu

O perfil Ubuntu executa `rea-agents@6.7.0` diretamente pelo Node, sem `npx`
na inicialização. Isso evita que consultas ao npm registry ou falhas de DNS
consumam o timeout de conexão MCP. O perfil Mac permanece inalterado.

Para provisionar a instalação local no Ubuntu:

```bash
~/.config/opencode/node-with-nvm.sh npm install \
  --prefix ~/.local/share/opencode/mcp/rea \
  --ignore-scripts --save-exact --no-audit --no-fund rea-agents@6.7.0
cd ~/.config/opencode
node apply-mcps.mjs ubuntu
```

A instalação e seu lockfile ficam fora deste repositório e do cache descartável
do `npx`. Não é necessário reinstalar a cada sessão. A configuração é recarregada
automaticamente; use `/reload` se `/mcps` ainda exibir o estado anterior.

## VPN padrão do Bitbucket

O perfil usa `packages/network-gateway/dist/launcher.js` no Ubuntu e configuração
privada `~/.config/mcp-suite/launchers/bitbucket.json`. Imagem, credenciais e perfil
VPN ficam no servidor. Cada tool anuncia `useVpn` com default true. Somente para
pedido explícito sem VPN, enviar `useVpn:false`; não há fallback nem retry.
O catálogo é descoberto sem rede e não comprova disponibilidade do túnel.
No Mac, atualizar este repositório e executar `node apply-mcps.mjs macos`; aplicação
e teste real no Mac ainda pendentes. Ubuntu aplicado, handshake/catalog confirmado.
Não usar `dist/index.js` diretamente como caminho padrão: essa entrada é legada
e não aplica o launcher VPN. Ver detalhes em `mcp-suite/docs/implementacoes/shared-vpn-launcher.md`.

## Pentest compartilhado com o MCP Hub

`pentest` (Ubuntu) e `pentest-mcp-emfforserver` (Mac) usam o **mesmo coordenador HTTP
do Hub**, em `http://172.26.0.10:7320/mcp`. Não iniciam outro processo Pentest nem
carregam `policy.json` de laboratório. Isso compartilha preferências persistentes,
concessões e o perfil VPN `proton-free` que já estão cadastrados no coordenador.
O nome do perfil é `proton-free`, não `pronto-free`; não é criada outra VPN.

O script `pentest-http-bridge.mjs` encaminha o protocolo stdio ao HTTP existente,
preservando a identidade do servidor, sessão e metadados. No Mac, a ponte roda
**no Ubuntu pelo SSH `emfforserver-local`**; não requer Docker ou token no Mac.
O token privado é lido apenas no Ubuntu em
`/home/administrador/.config/pentest-mcp/http-token`, sem copiá-lo para este
repositório, argumentos ou outra máquina. Os perfis versionados contêm somente o
caminho. O arquivo precisa ser regular, privado (0600), sem symlink e pertencer
ao usuário do processo ou root. Não alterar credenciais existentes para aplicar.

Pré-requisitos: uma versão Node `default` configurada pelo `nvm` no Ubuntu,
coordenador provisionado e acessível pelo Ubuntu e, no Mac, alias/chave SSH
existentes. Não abre portas,
reinicia serviços, cria autorização nem executa scan. Sem reconexão/retry de calls
ou fallback para outra instância/Direct. Fechar a ponte encerra só a sessão HTTP,
não cancela análises do manager compartilhado. Concorrência/capacidade também são
compartilhadas com o Hub, e suas permissões da web não participam do acesso MCP
direto: a credencial HTTP dá acesso às tools sujeitas à política do coordenador.

Após atualizar este repositório no Mac, execute `node apply-mcps.mjs macos`.
No Ubuntu, execute `node apply-mcps.mjs ubuntu`. O OpenCode recarrega a configuração;
se a sessão conservar a conexão antiga, use `/reload` e confira `/mcps`. Não é
necessário reiniciar o serviço OpenCode para aplicar o perfil.
Consulte `pentest_get_settings` e `pentest_get_capabilities`: devem anunciar
`proton-free` e as mesmas preferências do Hub. `pentest_check_network` verifica
saúde/identidade/guards, não mede IP público nem garante conectividade futura.
Perfil cadastrado não significa túnel saudável; gateway indisponível bloqueia os
testes igualmente nos dois clientes, sem fallback.

Validação local: `node --test apply-mcps.test.mjs pentest-http-bridge.test.mjs`.
Testes cobrem HTTP loopback, autenticação, sessão/metadados, limites, falhas sem
retry/vazamento e equivalência dos dois perfis. Não validam acesso SSH real pelo Mac.

Em 30/10/2026, a ponte foi aplicada no Ubuntu após conferir que a configuração ativa
não tinha diferenças exclusivas fora do Pentest; backup privado preservado fora do
Git. Consulta real pela própria tool do OpenCode confirmou a revisão 80, preferência
VPN e perfil `proton-free` do coordenador compartilhado. Leituras HTTP confirmaram
concessão válida para a página de teste. Nenhum cadastro ou preferência foi alterado.
`pentest_check_network` retornou `unavailable`: o container pinado existe e sua imagem
corresponde, mas o health está `unhealthy`. Isso é um problema operacional do gateway,
não ausência do perfil. Nenhum túnel/container/serviço foi reiniciado nem scan iniciado.
O perfil Mac foi preparado e testado estruturalmente; aplicação/SSH real no Mac pendentes.

Ativação/reversão: preservar ajustes exclusivos da configuração ativa antes de
aplicar; para reverter, restaurar o perfil versionado anterior e executar novamente
o script. Não substituir políticas/settings/token do Pentest nem reiniciar o gateway.

## Estrutura por ambiente

Este repositório (`emffor/opencode-config`) é usado pelo OpenCode tanto no
servidor Ubuntu quanto no Mac:

| Ambiente | Repositório (exemplo) e configuração global | Perfil versionado |
| --- | --- | --- |
| Ubuntu — servidor `emfforserver`, usuário `administrador` | `~/opencode-config` → `~/.config/opencode` | `configs/ubuntu.jsonc` |
| macOS — usuário `emffor` | `~/opencode-config` → `~/.config/opencode` | `configs/macos.jsonc` |

As alterações neste repositório devem preservar a compatibilidade dos dois
ambientes. Caminhos, comandos e MCPs específicos de um sistema devem ficar no
perfil correspondente, não na configuração compartilhada.

Agents, commands, skills, plugins e preferências comuns são compartilhados pelo Git.
Os MCPs e caminhos específicos de cada sistema ficam em perfis versionados:

- `configs/macos.jsonc`: configuração do Mac.
- `configs/ubuntu.jsonc`: configuração do Ubuntu, incluindo o MCP pentest.

O OpenCode lê `~/.config/opencode/opencode.jsonc`, gerado a partir do perfil e
dos controles booleanos desta máquina. O script converte `true` em `disabled: false`
e `false` em `disabled: true`. O arquivo gerado é local e ignorado pelo Git.
O `service.json` também é local e não versionado: cada máquina mantém sua própria
configuração privada do serviço, sem sincronizá-la pelo Git.

## Selecionar ou atualizar o perfil ativo

No Mac:

```bash
cd ~/.config/opencode
node apply-mcps.mjs macos
```

No Ubuntu:

```bash
cd ~/.config/opencode
node apply-mcps.mjs ubuntu
```

O script substitui o arquivo ativo (ou o link simbólico antigo) sem alterar o
perfil original. Preserve antes qualquer ajuste feito somente no arquivo ativo.
Ele valida os nomes e exige `true` ou `false` para todos os MCPs antes de gravar.

Depois de receber alterações nos perfis ou controles pelo Git, execute novamente
o script para atualizar a configuração ativa. Os controles são versionados;
credenciais continuam fora do repositório.

Para testar o script: `node --test apply-mcps.test.mjs`.

## Primeiro pull no Mac após esta organização

Como `opencode.jsonc` e `service.json` eram versionados, a remoção do rastreamento
pode remover suas cópias locais durante o pull. Antes dele, preserve ambos em
uma pasta privada fora do repositório:

```bash
backup_dir=$(mktemp -d "$HOME/opencode-config-backup.XXXXXX")
cp -p ~/.config/opencode/opencode.jsonc "$backup_dir/"
if [ -f ~/.config/opencode/service.json ]; then
  cp -p ~/.config/opencode/service.json "$backup_dir/"
fi
echo "Backup local: $backup_dir"
```

Após o pull, selecione `configs/macos.jsonc` conforme acima e restaure
`service.json` do backup se ele tiver sido removido. Se o Git recusar o pull por
alterações locais, não force nem descarte arquivos: preserve e revise as diferenças.

## Arquivos privados e gerados

Não versione `service.json`, arquivos `.env`, credenciais, backups ou
`node_modules`. As credenciais referenciadas pelos perfis continuam fora deste
repositório. Ignorar arquivos não remove cópias presentes no histórico do Git.
