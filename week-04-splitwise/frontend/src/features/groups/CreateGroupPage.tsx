import { Link, useNavigate } from 'react-router';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { buttonClass } from '../../components/button-class';
import { Field } from '../../components/Field';
import { fieldClass, fieldProps } from '../../components/field-props';
import { PageHeader } from '../../components/PageHeader';
import { TextField } from '../../components/TextField';
import { useForm } from '../../lib/use-form';
import { currencies } from './currencies';
import { createGroupSchema } from './group-schemas';
import { useCreateGroup } from './groups-api';

const CURRENCY_HINT = 'Used for every expense. It cannot be changed later.';

export function CreateGroupPage() {
  const navigate = useNavigate();
  const createGroup = useCreateGroup();
  const form = useForm(createGroupSchema, { name: '', currency: 'PKR' });
  const { error, ...currency } = form.field('currency');

  return (
    <div className="grid max-w-xl gap-8">
      <PageHeader title="New group" description="You can invite people after creating it." />
      <form
        noValidate
        className="grid gap-5"
        onSubmit={form.handleSubmit(async (values) => {
          const group = await createGroup.mutateAsync(values);
          await navigate(`/groups/${group.id}`, { replace: true });
        })}
      >
        {form.formError && <Alert>{form.formError}</Alert>}
        <TextField label="Group name" autoComplete="off" {...form.field('name')} />
        <Field id="currency" label="Currency" error={error} hint={CURRENCY_HINT}>
          <select
            {...currency}
            {...fieldProps('currency', error, CURRENCY_HINT)}
            className={fieldClass(error)}
          >
            {currencies.map(({ code, label }) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </Field>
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
