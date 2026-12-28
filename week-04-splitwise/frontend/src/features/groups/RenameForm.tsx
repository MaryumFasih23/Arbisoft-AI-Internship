import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { Section } from '../../components/Section';
import { TextField } from '../../components/TextField';
import { useForm } from '../../lib/use-form';
import { renameGroupSchema } from './group-schemas';
import { useChangeGroup, type Group } from './groups-api';

export function RenameForm({ group }: { group: Group }) {
  const change = useChangeGroup(group.id);
  const form = useForm(renameGroupSchema, { name: group.name });

  return (
    <Section title="Name" description={`The currency is ${group.currency} and cannot be changed.`}>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={form.handleSubmit(async (body) => {
          await change.mutateAsync({ path: `/groups/${group.id}`, method: 'PATCH', body });
        })}
      >
        {change.isSuccess && <Alert tone="success">The group has been renamed.</Alert>}
        {form.formError && <Alert>{form.formError}</Alert>}
        <TextField label="Group name" autoComplete="off" {...form.field('name')} />
        <Button
          type="submit"
          variant="secondary"
          loading={form.submitting}
          className="sm:justify-self-start"
        >
          Save name
        </Button>
      </form>
    </Section>
  );
}
