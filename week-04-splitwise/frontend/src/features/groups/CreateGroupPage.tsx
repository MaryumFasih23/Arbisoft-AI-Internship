import { Link, useNavigate } from 'react-router';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { buttonClass } from '../../components/button-class';
import { PageHeader } from '../../components/PageHeader';
import { SelectField } from '../../components/SelectField';
import { TextField } from '../../components/TextField';
import { useNotify } from '../../lib/notice-context';
import { useForm } from '../../lib/use-form';
import { currencies } from './currencies';
import { createGroupSchema } from './group-schemas';
import { useCreateGroup } from './groups-api';

const CURRENCY_HINT = 'Used for every expense. It cannot be changed later.';

export function CreateGroupPage() {
  const navigate = useNavigate();
  const notify = useNotify();
  const createGroup = useCreateGroup();
  const form = useForm(createGroupSchema, { name: '', currency: 'PKR' });

  return (
    <div className="grid max-w-xl gap-8">
      <PageHeader title="New group" description="You can invite people after creating it." />
      <form
        noValidate
        className="grid gap-5"
        onSubmit={form.handleSubmit(async (values) => {
          const group = await createGroup.mutateAsync(values);
          notify('Group created. Invite people in its settings.');
          await navigate(`/groups/${group.id}`, { replace: true });
        })}
      >
        {form.formError && <Alert>{form.formError}</Alert>}
        <TextField label="Group name" autoComplete="off" {...form.field('name')} />
        <SelectField label="Currency" hint={CURRENCY_HINT} {...form.field('currency')}>
          {currencies.map(({ code, label }) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </SelectField>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={form.submitting}>
            Create group
          </Button>
          <Link to="/" className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
