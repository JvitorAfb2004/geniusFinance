export const POLITICA_PRIVACIDADE = `POLÍTICA DE PRIVACIDADE — CESST Finance

Última atualização: 14 de dezembro de 2026

Esta Política de Privacidade descreve como a GENIUS WEB, inscrita no CNPJ sob o nº 66.107.006/0001-70, coleta, utiliza, armazena e protege os dados pessoais e financeiros dos usuários da plataforma CESST Finance, em conformidade com a Lei Geral de Proteção de Dados Pessoais (LGPD — Lei nº 13.709/2018).

1. INFORMAÇÕES GERAIS

Controlador dos dados: GENIUS WEB
CNPJ: 66.107.006/0001-70
E-mail para questões de privacidade: jvitorafb@gmail.com
Site: https://jvitorafb.site/
WhatsApp: +55 (74) 99942-5993

2. DADOS COLETADOS

2.1. Dados fornecidos pelo usuário:
- Dados de autenticação: nome, e-mail e senha (armazenada com hash seguro, bcrypt);
- Dados financeiros: transações (receitas, despesas, cartões de crédito), categorias, orçamentos, metas financeiras, metas de vendas, relatórios;
- Dados de CRM: leads (nome do cliente, e-mail, telefone, serviço, status, origem, descrição);
- Dados de projetos: projetos, tarefas, subtarefas, responsáveis, prazos, status, tipos de serviço;
- Configurações do usuário: preferências de exibição do dashboard, alertas, escopo ativo (pessoal ou empresarial).

2.2. Dados coletados automaticamente:
- Informações de uso: o servidor pode registrar endereço IP, tipo de navegador, sistema operacional e dados de sessão para fins de autenticação e segurança;
- Dados de cache local: a plataforma armazena preferências do usuário no localStorage do navegador (escopo ativo, visibilidade de valores, alertas e widgets do dashboard).

2.3. Dados NÃO coletados:
- A plataforma não utiliza cookies de rastreamento próprios;
- A plataforma não utiliza serviços de analytics (Google Analytics, etc.);
- A plataforma não coleta dados de localização geográfica precisa;
- A plataforma não realiza fingerprinting ou tracking entre sites.

3. FINALIDADES DO TRATAMENTO

Os dados são tratados para as seguintes finalidades:

- Autenticação e controle de acesso à plataforma (sessão por cookie);
- Armazenamento e exibição dos dados financeiros e de projetos inseridos pelo usuário;
- Compartilhamento de dados entre membros da mesma conta empresarial;
- Envio de convites para participação em contas empresariais (via banco de dados);
- Exportação de transações em CSV;
- Envio de e-mails transacionais (recuperação de acesso, convites e avisos);
- Suporte técnico;
- Cumprimento de obrigações legais.

4. BASES LEGAIS (LGPD)

O tratamento de dados pessoais é realizado com base nas seguintes hipóteses legais da LGPD:

- Execução de contrato (art. 7º, V): para autenticação, armazenamento e funcionamento da plataforma;
- Interesse legítimo (art. 7º, IX): para suporte técnico e segurança;
- Cumprimento de obrigação legal (art. 7º, II): quando exigido por lei.

5. COMPARTILHAMENTO DE DADOS

Os dados do usuário podem ser compartilhados nas seguintes situações:

5.1. Contas empresariais: quando o usuário participa de uma conta empresarial, os dados inseridos no escopo da conta (transações, projetos, leads, etc.) são acessíveis aos demais membros da conta, conforme as permissões definidas pelo administrador.

5.2. Prestadores de serviços:
- Provedor de hospedagem e banco de dados PostgreSQL contratado pela GENIUS WEB: armazenamento de dados;
- Provedor de envio de e-mails transacionais contratado pela GENIUS WEB: envio de mensagens solicitadas pelo usuário ou pela plataforma.

5.3. Autoridades competentes: quando exigido por lei, ordem judicial ou autoridade administrativa.

5.4. Os dados não são vendidos, alugados ou compartilhados para fins de marketing ou publicidade.

6. TRANSFERÊNCIA INTERNACIONAL DE DADOS

Os dados são armazenados em banco de dados PostgreSQL sob responsabilidade da GENIUS WEB, com backup gerenciado pela própria plataforma. A transferência internacional ocorre apenas se a infraestrutura de hospedagem contratada estiver localizada fora do Brasil.

Ao utilizar a plataforma, o usuário consente com a transferência internacional de seus dados para viabilizar o funcionamento do serviço, nos termos do art. 33 da LGPD.

7. ARMAZENAMENTO E RETENÇÃO

Os dados são armazenados em banco de dados PostgreSQL enquanto a conta do usuário estiver ativa.

O usuário pode solicitar a exclusão de seus dados pelo e-mail jvitorafb@gmail.com.

Após a solicitação de exclusão, os dados serão eliminados ou anonimizados, ressalvados os que precisem ser mantidos por prazo determinado em razão de obrigação legal ou regulatória, exercício regular de direitos ou ordem judicial.

8. DIREITOS DO TITULAR (LGPD)

Nos termos da LGPD, o usuário tem os seguintes direitos:

- Confirmar a existência de tratamento de seus dados (art. 18, I);
- Acessar seus dados (art. 18, II);
- Corrigir dados incompletos, inexatos ou desatualizados (art. 18, III);
- Solicitar anonimização, bloqueio ou eliminação de dados desnecessários ou excessivos (art. 18, IV);
- Solicitar a portabilidade dos dados (art. 18, V);
- Solicitar a eliminação dos dados tratados com consentimento (art. 18, VI);
- Obter informações sobre compartilhamento de dados (art. 18, VII);
- Revogar o consentimento (art. 18, IX).

Para exercer esses direitos, entre em contato pelo e-mail: jvitorafb@gmail.com.

O prazo para resposta é de até 15 dias, conforme o art. 19, II da LGPD.

9. SEGURANÇA DOS DADOS

A GENIUS WEB adota as seguintes medidas de segurança:

- Autenticação por e-mail e senha;
- Banco de dados PostgreSQL com os escopos isolados por conta e permissões de membro;
- Criptografia de dados em trânsito (HTTPS/TLS) e senhas com hash bcrypt;
- Separação lógica de dados por usuário (escopo pessoal) e por conta empresarial (escopo conta);
- Validação de integridade dos dados no servidor;
- Proteção contra escrita não autorizada (verificação de userId e papéis de membro);
- Credenciais gerenciadas exclusivamente pela plataforma (senhas armazenadas com hash);
- Isolamento de escopos: usuários não autenticados não têm acesso a nenhum dado.

10. localStorage

A plataforma utiliza o localStorage do navegador para armazenar preferências do usuário:

| Chave | Finalidade |
|---|---|
| gh_active_scope | Escopo ativo (pessoal ou conta empresarial) |
| dashboard_values_visible | Exibir/ocultar valores financeiros |
| dashboard_alerts_enabled | Ativar/desativar alertas do dashboard |
| dashboard_alerts_dismissed_ids | IDs de alertas dispensados |
| dashboard_widgets | Ordem/seleção de widgets do dashboard |
| gh_terms_accepted | Registro de aceite dos Termos de Uso e Política de Privacidade |

Nenhuma informação pessoal identificável é armazenada no localStorage.

11. UPLOAD DE ARQUIVOS

A plataforma permite upload de arquivos Excel (.xlsx) e CSV para importação de transações financeiras, além de anexos em PDF ou imagem (boletos e recibos) vinculados às transações. Os dados extraídos e os anexos são armazenados no banco de dados PostgreSQL e/ou no armazenamento de arquivos da plataforma.

12. CRIAÇÃO DE CONTA EMPRESARIAL E CONVITES

Ao criar uma conta empresarial, o usuário (proprietário) pode convidar outros usuários por e-mail. O e-mail do convidado é armazenado no banco de dados para viabilizar o convite.

O convidado pode verificar convites pendentes ao fazer login na plataforma com o mesmo e-mail.

13. ALTERAÇÕES NESTA POLÍTICA

Esta Política de Privacidade poderá ser atualizada periodicamente. A versão atualizada será publicada na plataforma, com indicação da data de atualização.

Alterações significativas serão comunicadas aos usuários por meio da plataforma.

14. CONTATO DO CONTROLADOR

GENIUS WEB
CNPJ: 66.107.006/0001-70
E-mail: jvitorafb@gmail.com
Site: https://jvitorafb.site/
WhatsApp: +55 (74) 99942-5993

Para exercer seus direitos como titular de dados ou esclarecer dúvidas sobre esta Política, utilize o e-mail acima.
`;
