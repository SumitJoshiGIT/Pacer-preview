import { ArrayUnique, IsArray, IsString } from 'class-validator';

// Idempotent full-replace, not incremental add/remove — the frontend is a
// checkbox matrix that saves as one batch, so "here is the complete set"
// is the natural shape, not a diff.
export class SetRolePermissionsDto {
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  permissionKeys: string[];
}
