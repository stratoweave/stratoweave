# Upload images

Upload each software image once and list the hardware models it supports.
Fleet Manager uses these mappings to offer images when you create a campaign.

## Before you start

- Sign in as an `admin` to manage images in the web UI. The image list can
  contain the image server password. Review [API access](running.md#users-and-roles)
  before granting access to the server.
- Configure a writable [image folder](running.md#the-image-folder).
- You need the image files, and the hardware models that each image is for.

## Upload images

1. Open **Images**.
2. Open the folder for the images. To make a folder, click **New folder**.
3. Click **Upload images**.
4. Select the image files. You can also drop the files on the page.
5. In **Models**, type each model that the image is for, and press Enter.
6. Make sure that each row has an **OS** and a **Version**.
7. Paste the publisher's checksum in **Checksum** if available. Check
   [which verification method applies](#image-verification).
8. To make an image the default of its family, select **Default**.
9. Click **Upload *n* images**.

![The Add images page with one file for the c8000v folder. Fleet Manager set the OS, the version and the family from the file name](../../images/fleet-manager/images-upload.png)

The files upload one at a time. When all the files are in the image list,
the page shows the folder again.

Fleet Manager fills in the OS, the version and the family from the file name
of an IOS XE image. For `c8000v-universalk9.17.18.03a.SPA.bin`, the family is
`c8000v-universalk9` and the version is `17.18.03a`.

The models must be the same as the models that the devices report, for
example `C8200L-1N-4T`. The suggestions show the models of your devices. To
use the models of an older image of the same family, click **Copy models
from *version***.

## Image verification

**Checksum** accepts MD5, SHA-256 and SHA-512 digests separated by spaces.
How IOS XE checks the staged file depends on the device's adapters.

| Connection | Check during preparation |
|---|---|
| IOS XE CLI available | Uses SHA-512 if present, then MD5 if SHA-512 is absent. With neither digest, including **SHA-256 alone**, it checks the image signature |
| No IOS XE CLI, with a NETCONF bootflash listing and image size | Compares the file size in bytes with the recorded size |
| No IOS XE CLI and either the listing or size is missing | Transfers the image without a file check |

If you require a digest comparison, enable the [IOS XE CLI](devices.md#add-a-device)
and supply the publisher's SHA-512 digest. See
[IOS XE preparation](../../reference/software-upgrade.md#prepare) for details.

## Default images

**New campaign** preselects the default image for each model. Each family
has at most one default. Selecting a new default replaces the previous one.

![The c8000v folder of the image list. The tag default shows under 17.18.03a. Above the list are the Image URL base and the Prepare bandwidth](../../images/fleet-manager/images-list.png)

If no default image or two default images list a model, **New campaign**
does not select an image for that model.

To change the default image, click the name of the image, select **Default
of *family***, and click **Save**.

## How devices get the images

- **SCP from Fleet Manager.** If the device has the SCP connection,
  Fleet Manager sends the file from its image folder to the
  [device](devices.md#add-a-device).
- **From an image server.** Each other device gets the image from the URL
  base, followed by the path of the file in the image folder. The image
  server must have the same folders as the image folder.

For devices that use an image server, set the URL base.

1. Open **Images**.
2. Type the **Image URL base**, for example
   `scp://user:password@192.0.2.10//srv/images/`.
3. Click **Save**.

In an `scp` URL, the path starts in the home folder of the user. Two slashes
after the host start the path at `/`. The URL base can also be an HTTP URL,
for example `http://192.0.2.10/images/`.

If the device gets its images through a VRF, type the VRF in **File
transfer** on the page of the device. The device configuration sets the
source interface, for example with `ip ssh source-interface`. SCP from
Fleet Manager needs no VRF.

See [Image transfer](../../reference/software-upgrade.md#image-transfer)
for the IOS XE copy methods and time limits.

If the image list has no URL base, and a device in a campaign has no SCP
connection, the plan shows the alarm "no url-base in the image list: devices
cannot fetch images".

## Move, rename and delete images

To move, rename or delete an image, open the menu at the end of its row. You
can also right-click the row. To move several images, select their rows and
drag them to a folder.

A move or a rename changes only the path of the file. The image keeps its
name in the image list.

!!! warning
    Do not delete an image that a campaign uses. The campaign shows the alarm
    "image *name* is not in the image list", and it cannot upgrade the
    devices of that image.

A campaign [locks the image](planning.md#image-locks) when it lets a device
prepare or start its upgrade. While locked, the image cannot be deleted,
moved, renamed or assigned a different version.
