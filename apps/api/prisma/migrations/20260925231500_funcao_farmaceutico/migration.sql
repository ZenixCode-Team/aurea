-- Acrescenta FARMACEUTICO ao fim de `profissionais.funcao`.
--
-- Seguro em tabela quente: em MySQL 8, acrescentar valor NO FIM de um ENUM que continua
-- com menos de 256 valores é mudança só de metadado — ALGORITHM=INSTANT, sem reescrever
-- linha e sem lock de tabela. O que exigiria reescrita (e por isso não é feito aqui) é
-- inserir no meio, reordenar ou remover valor: o ENUM é armazenado pelo ordinal, e mexer
-- na ordem troca o significado das linhas que já existem.
--
-- ROLLBACK: nenhuma linha usa FARMACEUTICO no momento da aplicação, então voltar é
-- devolver o ENUM anterior. Se já houver profissional com a função, o rollback PERDE o
-- dado dessas linhas (MySQL as converte para string vazia) — então, antes de reverter:
--   SELECT id, nome FROM profissionais WHERE funcao = 'FARMACEUTICO';
-- e realoque ou desative essas contas primeiro.
--
--   ALTER TABLE `profissionais` MODIFY `funcao`
--     ENUM('MEDICO','ENFERMEIRO','TECNICO_DE_ENFERMAGEM','NUTRICIONISTA','PSICOLOGO') NOT NULL;

-- AlterTable
ALTER TABLE `profissionais` MODIFY `funcao` ENUM('MEDICO', 'ENFERMEIRO', 'TECNICO_DE_ENFERMAGEM', 'NUTRICIONISTA', 'PSICOLOGO', 'FARMACEUTICO') NOT NULL;
